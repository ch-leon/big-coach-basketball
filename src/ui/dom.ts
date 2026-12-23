// src/ui/dom.ts — dependency-free DOM helper kit + the injected UI stylesheet.
// See ARCHITECTURE §1.6 (DOM-overlay decision) and BAK-163. No Phaser imports.
//
// The #ui-root container is `pointer-events: none` (index.html / BAK-157) so the
// Phaser world stays draggable underneath the overlay. Interactive controls
// created here opt back in with `pointer-events: auto` (see the injected CSS),
// so only real buttons/panels capture input and taps fall through the gaps.

import { COLOR_TOKENS as T } from './tokens';
import { restoreFocusWhenUncovered, ROTATE_ON_CLASS } from './orientation';
import { listenForHaptics } from './haptics';

const STYLE_ID = 'nrl-ui-styles';
const ROOT_ID = 'ui-root';

/** Options accepted by {@link el}. */
export interface ElOpts {
  class?: string;
  text?: string;
  html?: string;
  attrs?: Record<string, string>;
  onClick?: () => void;
}

/**
 * Generic element factory. Sets class/text/html/attrs, wires an optional click
 * handler, and appends any children (Nodes or strings). Strings become text
 * nodes. `text` and `html` are mutually exclusive; `html` wins if both given.
 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  opts: ElOpts = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (opts.class) node.className = opts.class;
  if (opts.html !== undefined) {
    node.innerHTML = opts.html;
  } else if (opts.text !== undefined) {
    node.textContent = opts.text;
  }
  if (opts.attrs) {
    for (const [k, v] of Object.entries(opts.attrs)) node.setAttribute(k, v);
  }
  if (opts.onClick) node.addEventListener('click', opts.onClick);
  for (const child of children) {
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

/** A dark pixel-art panel (`div.nrl-panel`). */
export function panel(opts: { class?: string } = {}, ...children: (Node | string)[]): HTMLDivElement {
  const cls = opts.class ? `nrl-panel ${opts.class}` : 'nrl-panel';
  return el('div', { class: cls }, ...children);
}

/** A chunky pixel-art button (`button.nrl-btn`) wired to `onClick`. */
export function button(
  label: string,
  onClick: () => void,
  opts: { class?: string } = {},
): HTMLButtonElement {
  const cls = opts.class ? `nrl-btn ${opts.class}` : 'nrl-btn';
  return el('button', { class: cls, text: label, onClick, attrs: { type: 'button' } });
}

/** Get (or lazily create) the #ui-root overlay container. */
export function getRoot(): HTMLElement {
  let root = document.getElementById(ROOT_ID);
  if (!root) {
    root = document.createElement('div');
    root.id = ROOT_ID;
    // Mirror the base CSS from index.html in case the root is created here
    // (e.g. in an isolated preview/test harness without the full page).
    root.style.position = 'absolute';
    root.style.inset = '0';
    root.style.pointerEvents = 'none';
    document.body.appendChild(root);
  }
  return root;
}

/**
 * Mount a node into #ui-root (creating the root if absent). Ensures the shared
 * stylesheet is injected first. Returns the mounted node.
 */
export function mount(node: HTMLElement): HTMLElement {
  ensureStyles();
  getRoot().appendChild(node);
  return node;
}

// ── Layering rule (GitHub #14, Broadcast Quiet) ─────────────────────────────
// The grounds (or the pitch) are always visible. The dock at the bottom is the
// only navigation and never moves; every nav screen opens as a navy *sheet*
// above it (top 12, sides 12, bottom = the dock's height + 12), so the dock
// stays whole and tappable while a screen is open. Only one screen is open at a
// time (opening another, e.g. from the dock, replaces it). Tapping the open
// screen's tab, or CLUB, closes it.
//
// The dock publishes its live height as a CSS custom property (--nrl-nav-h, see
// trackChromeInset) which `.nrl-screen-region` uses for its bottom inset, so it
// collapses to the full viewport when the dock is hidden (match mode).
// The resource strip publishes its height as --nrl-hud-h for the top inset.
//
// True dialogs (confirmations, the facility card, settings) still use
// openModal() without `screen`, which covers everything at z-index 100.
//
// z-order: sheets 50 · dock 55 · Office 56 · toasts 60 · modals 100 · tutorial 200.
//
// Safe areas (#347): env(safe-area-inset-*) is read once into --nrl-safe-t/r/b/l
// and everything else uses those, so a check can simulate a notch where the
// browser reports none (scripts/e2e-webkit.mjs, WebKit on Linux).

/** CSS custom property holding the HUD strip's current height. */
export const HUD_INSET_VAR = '--nrl-hud-h';
/** CSS custom property holding the nav bar's current height. */
export const NAV_INSET_VAR = '--nrl-nav-h';
/** CSS custom property holding the rail's width (the dock down the left, RAIL_QUERY); 0 otherwise. */
export const RAIL_INSET_VAR = '--nrl-rail-w';
/** Touch devices use the same side navigation in the browser and native apps. */
export const RAIL_QUERY = '(orientation: landscape) and (pointer: coarse)';

/**
 * Pure single-slot registry for "the open screen". Opening a new entry runs the
 * previous entry's closer first; close() is idempotent and re-entrancy safe (a
 * closer that itself calls close() is a no-op). DOM-free for unit testing.
 */
export class ScreenSlot<T = unknown> {
  private current: { key: T; close: () => void } | null = null;

  /** Close whatever is open, then make `key` the open screen. */
  open(key: T, close: () => void): void {
    this.close();
    this.current = { key, close };
  }

  /** Close the open screen (if any). Returns true if something was closed. */
  close(): boolean {
    const cur = this.current;
    if (!cur) return false;
    this.current = null;
    cur.close();
    return true;
  }

  /** The open screen's key, or null. */
  get active(): T | null {
    return this.current?.key ?? null;
  }
}

const screenSlot = new ScreenSlot<HTMLElement>();
const screenListeners = new Set<(key: string | null) => void>();

/** Attribute naming which nav destination an open screen belongs to (the nav marks that tab). */
export const SCREEN_KEY_ATTR = 'data-screen-key';
/**
 * On a sheet that took another's place (#605). It has no entrance: the rise starts from
 * nothing, so between two sheets the grounds showed through for its first frames.
 */
export const SCREEN_SWAP_ATTR = 'data-swap';
/**
 * On a sheet that took a different screen's place, until its content has settled: the sheet and
 * its header are there at once (#605) and what is under the header fades up. Taken off when the
 * fade ends, so a screen that redraws itself later does not blink.
 */
export const SCREEN_SETTLE_ATTR = 'data-settle';

// The turn a sheet last came down in (#605). A sheet opened in that same turn takes its
// place: nothing was drawn between the two. For a screen that closes before it opens the
// next (History's ◂ back).
let sheetLeftAt: number | null = null;

/**
 * The document timeline's clock: it holds still through a turn of the event loop (a tap's
 * handlers and the microtasks after them) and moves on with the frames, so two equal reads
 * have no frame between them. Null where there is none (the unit tests).
 */
function turnClock(): number | null {
  const t = document.timeline?.currentTime;
  return typeof t === 'number' ? t : null;
}

/**
 * A sheet has just come down, or Office's tiles (nav.ts): a sheet that opens in the same
 * turn is a swap, with no entrance (#605).
 */
export function sheetLeaving(): void {
  sheetLeftAt = turnClock();
}

function emitScreenChange(): void {
  const key = screenKey();
  for (const fn of screenListeners) fn(key);
}

/** Fade a swapped-in sheet's content up once. Opacity only: nothing moves and every tap lands. */
function settle(node: HTMLElement): void {
  node.setAttribute(SCREEN_SETTLE_ATTR, '');
  const done = (e: AnimationEvent): void => {
    if (e.animationName !== 'nrl-settle') return;
    node.removeAttribute(SCREEN_SETTLE_ATTR);
    node.removeEventListener('animationend', done);
  };
  node.addEventListener('animationend', done);
}

/**
 * Show `node` as THE open screen in the screen region (between HUD and nav).
 * Any previously open screen and any open dialog are closed first. `onClose`
 * runs when the screen is closed by any route (its own Close button calling
 * closeScreen(), another screen opening, or a match starting). `key` is the nav
 * destination it belongs to ('squad', 'finance', …), so the nav can mark it open
 * (#344). A sheet opened on the bare grounds rises in; one that takes another's
 * place, or Office's, is there at once (#605). Returns `node`.
 */
export function openScreen(node: HTMLElement, onClose?: () => void, key?: string): HTMLElement {
  ensureStyles();
  closeModal();
  node.classList.add('nrl-screen-region');
  if (key) node.setAttribute(SCREEN_KEY_ATTR, key);
  // Read before the slot closes the sheet that is up; a sheet opened on the bare grounds keeps its rise.
  const turn = turnClock();
  const swap = screenSlot.active !== null || (turn !== null && turn === sheetLeftAt);
  node.toggleAttribute(SCREEN_SWAP_ATTR, swap);
  // The same screen drawn again (a lazy screen's "Loading…" giving way) is not a move: no fade.
  if (swap && (!key || key !== screenKey())) settle(node);
  screenSlot.open(node, () => {
    node.remove();
    sheetLeaving();
    onClose?.();
    if (screenSlot.active === null) emitScreenChange();
  });
  getRoot().appendChild(node);
  emitScreenChange();
  return node;
}

/** Close the open screen, if any. */
export function closeScreen(): void {
  screenSlot.close();
}

/** The currently open screen element, if any. */
export function activeScreen(): HTMLElement | null {
  return screenSlot.active;
}

/** The nav destination of the open screen, or null (no screen, or one with no key). */
export function screenKey(): string | null {
  return screenSlot.active?.getAttribute(SCREEN_KEY_ATTR) ?? null;
}

/** Re-tag the open screen (a tabbed screen switching tabs). */
export function setScreenKey(key: string): void {
  const node = screenSlot.active;
  if (!node || node.getAttribute(SCREEN_KEY_ATTR) === key) return;
  node.setAttribute(SCREEN_KEY_ATTR, key);
  emitScreenChange();
}

/** Call `fn` with the open screen's key whenever a screen opens or closes. Returns unsubscribe. */
export function onScreenChange(fn: (key: string | null) => void): () => void {
  screenListeners.add(fn);
  return () => screenListeners.delete(fn);
}

/**
 * The one header row of a sheet (#336): title (with an optional one-line
 * summary beside it), the sheet's controls pushed right. Sheets close from the
 * dock (their tab, or CLUB); `close: true` adds a ✕ at the right end for a
 * screen the dock does not hold.
 */
export function screenHead(
  title: string,
  opts: { sub?: HTMLElement; controls?: Node[]; onClose?: () => void; close?: boolean; lead?: Node[] } = {},
): HTMLElement {
  const titles = el('div', { class: 'nrl-screen-titles' }, ...(opts.lead ?? []));
  if (title) titles.append(el('span', { class: 'nrl-screen-title', text: title }));
  if (opts.sub) titles.append(opts.sub);
  const head = el('div', { class: 'nrl-screen-head' }, titles, el('div', { class: 'nrl-screen-tools' }, ...(opts.controls ?? [])));
  if (opts.close || opts.onClose) {
    const x = button('✕', opts.onClose ?? (() => closeScreen()), { class: 'nrl-screen-x' });
    x.setAttribute('aria-label', 'Close');
    head.append(x);
  }
  return head;
}

/** One choice in a {@link segmented} control. */
export interface SegItem<T extends string> {
  id: T;
  label: string;
  title?: string;
}

/** Handle to a segmented control: its element, and a setter for the selected item. */
export interface Segmented<T extends string> {
  el: HTMLElement;
  buttons: Map<T, HTMLButtonElement>;
  set(id: T): void;
}

/**
 * The sub-navigation inside a sheet: a panel track of choices, the selected one
 * white with navy words (SuperCOOKED §3.8), or orange with `main: true` for a
 * screen's main switch (Squad / Recruit). `onPick` runs on a tap of an unselected
 * item (and of the selected one with `repeat: true`); the caller re-renders and
 * calls set().
 */
export function segmented<T extends string>(
  items: readonly SegItem<T>[],
  selected: T | null,
  onPick: (id: T) => void,
  opts: { class?: string; label?: string; repeat?: boolean; main?: boolean } = {},
): Segmented<T> {
  const cls = ['nrl-seg', ...(opts.main ? ['nrl-seg-main'] : []), ...(opts.class ? [opts.class] : [])].join(' ');
  const track = el('div', { class: cls, attrs: { role: 'group' } });
  if (opts.label) track.setAttribute('aria-label', opts.label);
  const buttons = new Map<T, HTMLButtonElement>();
  let current = selected;
  for (const it of items) {
    const b = button(it.label, () => {
      if (it.id === current && !opts.repeat) return;
      onPick(it.id);
    });
    b.setAttribute('data-seg', it.id);
    if (it.title) b.title = it.title;
    buttons.set(it.id, b);
    track.append(b);
  }
  const set = (id: T | null): void => {
    current = id;
    for (const [k, b] of buttons) b.setAttribute('aria-pressed', String(k === id));
    revealSeg(track);
  };
  set(selected);
  watchSeg(track);
  return { el: track, buttons, set };
}

/** The fade on a track's cut side, and how far clear of it the selection is brought, in px (the CSS below says 24px too). */
const SEG_PEEK = 24;

/**
 * Where a track that scrolls sideways should scroll to so the selected button
 * (`left` and `width`, in the track's content) is wholly on show with SEG_PEEK of
 * its neighbour beside it, or null when it already is (#611). Pure.
 */
export function segScrollLeft(view: { scrollLeft: number; room: number; full: number }, left: number, width: number): number | null {
  const from = Math.max(0, left - SEG_PEEK);
  const to = Math.min(view.full, left + width + SEG_PEEK);
  if (from >= view.scrollLeft - 1 && to <= view.scrollLeft + view.room + 1) return null;
  return from < view.scrollLeft ? from : Math.max(0, Math.min(left, to - view.room));
}

/** The side(s) a scrolled track is cut on, for its edge fade; null when it all fits (#611). Pure. */
export function segCut(view: { scrollLeft: number; room: number; full: number }): 'start' | 'end' | 'both' | null {
  const start = view.scrollLeft > 1;
  const end = view.scrollLeft + view.room < view.full - 1;
  return start && end ? 'both' : start ? 'start' : end ? 'end' : null;
}

/** Mark the track's cut sides (data-cut) and, with `behavior`, bring its selected button into it. */
function syncSeg(track: HTMLElement, behavior?: ScrollBehavior): void {
  if (!track.clientWidth) return; // not on the page (or not shown) yet
  const view = { scrollLeft: track.scrollLeft, room: track.clientWidth, full: track.scrollWidth };
  const b = behavior ? track.querySelector<HTMLElement>('[aria-pressed="true"]') : null;
  // On the track itself, never scrollIntoView: that scrolls the sheet and the page too.
  const left = b ? segScrollLeft(view, b.offsetLeft - (b.offsetParent === track ? 0 : track.offsetLeft), b.offsetWidth) : null;
  if (left !== null && behavior) track.scrollTo({ left, behavior });
  const cut = segCut({ ...view, scrollLeft: track.scrollLeft });
  if (cut === track.getAttribute('data-cut')) return;
  if (cut) track.setAttribute('data-cut', cut);
  else track.removeAttribute('data-cut');
}

/** Bring a `.nrl-seg` track's selected button into it (#611): a glide, or at once under reduced motion. */
export function revealSeg(track: HTMLElement): void {
  syncSeg(track, typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
}

let segWatch: ResizeObserver | null = null;
/**
 * Keep a `.nrl-seg` track's cut sides faded as it scrolls and resizes, and its
 * selection in view when it lands on the page (set() runs before that) or changes
 * size (#611). One observer for every track: it is handed the track that changed
 * and keeps none, and a track stays watched off the page, as Settings builds its
 * popup once and mounts it again each time.
 */
export function watchSeg(track: HTMLElement): void {
  if (typeof ResizeObserver === 'undefined') return;
  track.addEventListener('scroll', () => syncSeg(track), { passive: true });
  segWatch ??= new ResizeObserver((entries) => {
    for (const e of entries) syncSeg(e.target as HTMLElement, 'auto');
  });
  segWatch.observe(track);
}

/** A "◂ SQUAD" button back to the screen this one was opened from. */
export function backButton(label: string, onClick: () => void): HTMLButtonElement {
  const b = button(`◂ ${label}`, onClick, { class: 'nrl-back' });
  b.setAttribute('data-back', '');
  return b;
}

/** The dock's three parts, created on first use (the HUD fills status and play, the nav the tabs). */
export interface DockParts {
  wrap: HTMLElement;
  dock: HTMLElement;
  status: HTMLElement;
  tabs: HTMLElement;
  play: HTMLElement;
}

let dockParts: DockParts | null = null;

/**
 * The dock: the only navigation, bottom 12 / sides 12, 64 tall. Left the
 * status block (week), then the tabs, then PLAY WEEK. Its height
 * (plus the 12px under it) is published as --nrl-nav-h, so sheets sit above it.
 */
export function dock(): DockParts {
  if (dockParts && dockParts.wrap.isConnected) return dockParts;
  ensureStyles();
  const status = el('div', { class: 'nrl-dock-status' });
  const tabs = el('div', { class: 'nrl-dock-tabs nrl-nav', attrs: { role: 'navigation', 'aria-label': 'Club' } });
  const play = el('div', { class: 'nrl-dock-play' });
  const d = el('div', { class: 'nrl-dock' }, status, tabs, el('div', { class: 'nrl-dock-spacer' }), play);
  const wrap = el('div', { class: 'nrl-dock-wrap' }, d);
  mount(wrap);
  trackDockInset(wrap);
  dockParts = { wrap, dock: d, status, tabs, play };
  return dockParts;
}

/** Every size published into a CSS property, the dock's first: its rail narrows the strip. */
const insetPublishers = new Set<() => void>();
let publishDockInset: (() => void) | undefined;

/**
 * Publish those sizes now. The observers do it a frame or more after chrome comes back (a match
 * has just ended), which is too late for a scene that frames its camera as it is created.
 */
export function publishInsets(): void {
  publishDockInset?.();
  for (const publish of insetPublishers) publish();
}

/**
 * The dock's room, kept live: its height as --nrl-nav-h when it lies along the bottom, or its
 * width as --nrl-rail-w when it stands as the rail (RAIL_QUERY), with --nrl-nav-h only its foot.
 * Hidden (a live match) both are 0.
 */
function trackDockInset(wrap: HTMLElement): void {
  const root = document.documentElement.style;
  const rail = typeof matchMedia === 'function' ? matchMedia(RAIL_QUERY) : null;
  const railOn = (): boolean => !!rail?.matches;
  const publish = (): void => {
    const on = railOn();
    // On the rail what lies under everything is only its foot (the home bar's inset), so a dialog,
    // a toast or the tutorial clears that as it clears the dock.
    const foot = on && wrap.offsetWidth > 0 ? parseFloat(getComputedStyle(wrap).paddingBottom) || 0 : 0;
    root.setProperty(NAV_INSET_VAR, on ? `${foot}px` : `${wrap.offsetHeight}px`);
    root.setProperty(RAIL_INSET_VAR, on ? `${wrap.offsetWidth}px` : '0px');
  };
  publishDockInset = publish;
  publish();
  // The rail's width from the observer goes a frame later: it moves the strip, which has its own
  // observer, and resizing that inside this callback is a ResizeObserver loop error. The bottom
  // dock's height goes at once, as it always has.
  let frame = 0;
  const later = (): void => {
    if (!railOn() || typeof requestAnimationFrame !== 'function') return publish();
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; publish(); });
  };
  rail?.addEventListener?.('change', later);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(later).observe(wrap);
}

/**
 * Publish `node`'s rendered height into the CSS custom property `cssVar` on
 * <html>, kept live with a ResizeObserver (wrapping, font scaling, and
 * display:none → 0). Returns a disposer that stops observing and resets the
 * property to 0px. `observeFirst` also uses the observer for the first size
 * when available, avoiding a forced layout while the chrome mounts.
 */
export function trackChromeInset(node: HTMLElement, cssVar: string, opts: { defer?: boolean; observeFirst?: boolean } = {}): () => void {
  const rootStyle = document.documentElement.style;
  const publish = (height = node.offsetHeight): void => {
    rootStyle.setProperty(cssVar, `${Math.round(height)}px`);
  };
  if (typeof ResizeObserver === 'undefined') {
    publish();
    return () => rootStyle.setProperty(cssVar, '0px');
  }
  // The rail's card tray can use the observer for its first size. It publishes a frame
  // later because resizing the sheet from this callback triggers a ResizeObserver loop error (#1633).
  const defer = opts.defer && typeof requestAnimationFrame === 'function';
  if (!defer && !opts.observeFirst) publish();
  let frame: number | undefined;
  let height: number | undefined;
  const onResize: ResizeObserverCallback = ([entry]) => {
    height = entry?.borderBoxSize?.[0]?.blockSize;
    if (!defer) return publish(height);
    frame ??= requestAnimationFrame(() => { frame = undefined; publish(height); });
  };
  const ro = new ResizeObserver(onResize);
  ro.observe(node, { box: 'border-box' });
  const publishNow = (): void => publish();
  insetPublishers.add(publishNow);
  return () => {
    ro.disconnect();
    insetPublishers.delete(publishNow);
    if (frame !== undefined) cancelAnimationFrame(frame);
    rootStyle.setProperty(cssVar, '0px');
  };
}

/** The double-tap guard's reach (#598): a repeat inside 400ms and 32px of the last tap it let through. */
export const DOUBLE_TAP = { ms: 400, px: 32 } as const;

/**
 * Double-tap guard (#598), opt-in: put it on the node whose content a tap redraws
 * (Recruit's list, Staff's list, the facility card, the Playbook's body). A tap
 * that signs or hires redraws the list, a different action then sits under the
 * finger, and the second tap of a double tap fired it: SIGN signed the next
 * player, HIRE turned into RELEASE. So a click is dropped when it lands within
 * DOUBLE_TAP of the last click let through AND `container`'s content has
 * changed since that click: nodes added, removed or re-labelled, whether the
 * tapped button was replaced or rewritten in place (a MutationObserver, read at
 * the click with takeRecords; without one, the tapped node having left the
 * document). A repeat on content that held still goes through. So does a tap
 * somewhere else, a tap later (a second signing half a second on), and a
 * keyboard or scripted click (detail 0: no finger). A dropped click does not
 * restart the window. Not global: decision cards are answered in one spot, one
 * after another.
 */
export function guardDoubleTap(container: HTMLElement): void {
  let last: { t: number; x: number; y: number; target: EventTarget | null } | null = null;
  let changed = false;
  const seen = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => { changed = true; });
  seen?.observe(container, { childList: true, characterData: true, subtree: true });
  container.addEventListener('click', (e) => {
    if (e.detail === 0) return;
    if (seen && seen.takeRecords().length > 0) changed = true;
    const redrawn = changed || (last?.target as Node | null | undefined)?.isConnected === false;
    if (last && redrawn && e.timeStamp - last.t < DOUBLE_TAP.ms
      && Math.hypot(e.clientX - last.x, e.clientY - last.y) <= DOUBLE_TAP.px) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    last = { t: e.timeStamp, x: e.clientX, y: e.clientY, target: e.target };
    changed = false;
  }, true);
}

/** A two-tap Sell or Release waiting for its second tap (#612): the class its button wears, and how long it waits. */
export const ARMED_CLASS = 'nrl-btn-armed';
export const ARMED_MS = 4000;
/** A tap this soon after the one that armed the button is the same stab at the screen, not an answer (#617; as SKIP, #601). */
export const ARMED_REPEAT_MS = 300;

/** Whether a tap on an armed button confirms. `armedForMs` is how long it has been armed. */
export function armedTap(armedForMs: number): boolean {
  return armedForMs >= ARMED_REPEAT_MS;
}

/**
 * Start an armed button's wait (#612; Contracts and the player page). `disarm` runs
 * once: after ARMED_MS, or on a pointerdown anywhere but the armed button, which
 * is found by ARMED_CLASS so a re-render may swap the node. `disarm` puts the
 * button back in place rather than re-rendering: the tap that disarmed it still
 * lands on what it was aimed at. The returned function calls the wait off (the
 * second tap, or the screen closing).
 */
export function armGuard(disarm: () => void): () => void {
  const drop = (): void => { clearTimeout(timer); document.removeEventListener('pointerdown', onDown, true); };
  const fire = (): void => { drop(); disarm(); };
  const onDown = (e: Event): void => { if (!(e.target as Element | null)?.closest?.(`.${ARMED_CLASS}`)) fire(); };
  const timer = setTimeout(fire, ARMED_MS);
  document.addEventListener('pointerdown', onDown, true);
  return drop;
}

/** The class a scrolling list wears while it has more below (#610): its foot fades out. */
export const SCROLL_MORE_CLASS = 'nrl-scroll-more';

/** Whether `box` has more below what it shows; a pixel's slack for heights that are not whole. */
export function moreBelow(box: Pick<HTMLElement, 'scrollTop' | 'clientHeight' | 'scrollHeight'>): boolean {
  return box.scrollTop + box.clientHeight < box.scrollHeight - 1;
}

/** Put the cue on `box`, or take it off. toggle, not add: it writes the class only on a change, so hintScroll's own observer is not woken by it. */
function syncMore(box: HTMLElement): void {
  box.classList.toggle(SCROLL_MORE_CLASS, moreBelow(box));
}

let moreWatch: ResizeObserver | null = null;
/**
 * Scroll cue (#610), opt-in: put it on a list that scrolls inside a sheet. A phone
 * draws no scrollbar until a finger moves, and a list that ends on a whole row
 * looked complete (a four-man squad). The list fades at its foot while there is
 * more below, and not at the end or when it all fits. Looked at again on a scroll,
 * when the box changes size (a hint closed, the phone turned; one observer for
 * every list, as watchSeg has) and when its rows or its own class and style change
 * (a redraw, a toast's reserve at its foot). A list that is replaced, not refilled
 * (the ladder), is given it again as it is built. Returns the way to take it off.
 */
export function hintScroll(box: HTMLElement): () => void {
  const check = (): void => syncMore(box);
  box.addEventListener('scroll', check, { passive: true });
  if (typeof ResizeObserver !== 'undefined') {
    moreWatch ??= new ResizeObserver((entries) => { for (const e of entries) syncMore(e.target as HTMLElement); });
    moreWatch.observe(box);
  }
  const redrawn = typeof MutationObserver === 'undefined' ? null : new MutationObserver(check);
  redrawn?.observe(box, { childList: true, attributes: true, attributeFilter: ['class', 'style'] });
  check();
  return () => {
    box.removeEventListener('scroll', check);
    moreWatch?.unobserve(box);
    redrawn?.disconnect();
    box.classList.remove(SCROLL_MORE_CLASS);
  };
}

/** Currently open modal overlay, if any (guards against stacking). */
let openModalEl: HTMLElement | null = null;
/** The open dialog's `onRemove` (#617): runs when closeModal takes it down, by any route. */
let openModalRemoved: (() => void) | null = null;
let releaseModalFocus: (() => void) | null = null;
const dialogListeners = new Set<() => void>();
function emitDialogChange(): void {
  for (const fn of dialogListeners) fn();
}
/**
 * Whether a dialog has closed since the last frame was drawn (#606). One opened now takes its
 * place before the dim is seen to go (◂ back from a rival's player closes his page, then opens
 * the squad again), so it is a swap as much as one opened over an open dialog.
 */
let closedThisFrame = false;

interface ModalOptions {
  class?: string;
  screen?: boolean;
  fullScreen?: boolean;
  closeButton?: boolean;
  region?: boolean;
  key?: string;
  cut?: boolean;
  onRemove?: () => void;
  /** A floating card that intentionally keeps the grounds usable. */
  floating?: boolean;
  /** A blocking dialog that can only be left through its own actions. */
  dismissible?: boolean;
  closeOnEscape?: boolean;
  initialFocus?: HTMLElement;
  /** Return to this opener, or the active element by default. Use false if onRemove owns focus. */
  restoreFocus?: HTMLElement | false | undefined;
}

const TAB_STOPS = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]';

/** Inert the game and covered UI, including chrome mounted after a save resumes. */
function coverModalBackground(root: HTMLElement, modal: HTMLElement, allowToasts: boolean): () => void {
  const game = document.getElementById('game-root');
  const covered = new Set<Element>();
  const cover = (node: Element): void => {
    if (node === modal || (allowToasts && node.classList.contains('nrl-toast-lane')) || node.hasAttribute('inert')) return;
    covered.add(node);
    node.setAttribute('inert', '');
  };
  const uncover = (node: Element): void => {
    if (covered.delete(node)) node.removeAttribute('inert');
  };
  if (game) cover(game);
  for (const node of Array.from(root.children)) cover(node);
  const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => {
    for (const node of covered) if (node !== game && node.parentNode !== root) uncover(node);
    for (const node of Array.from(root.children)) cover(node);
  });
  observer?.observe(root, { childList: true });
  return () => {
    observer?.disconnect();
    for (const node of covered) uncover(node);
  };
}

function containModalKeyboard(box: HTMLElement, opts: ModalOptions): () => void {
  box.setAttribute('tabindex', '-1');
  (opts.initialFocus ?? box).focus({ preventScroll: true });
  const onTab = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey
      || document.documentElement.classList.contains(ROTATE_ON_CLASS)) return;
    // Walk the current controls so swapping a panel or disabling a button leaves no stale stops.
    const stops = Array.from(box.querySelectorAll<HTMLElement>(TAB_STOPS)).filter(node =>
      node.tabIndex >= 0 && !node.matches(':disabled') && !node.closest('[hidden], [inert]')
      && node.getClientRects().length > 0 && getComputedStyle(node).visibility === 'visible');
    const index = stops.findIndex(node => node === document.activeElement);
    const next = index < 0 ? (event.shiftKey ? stops.length - 1 : 0)
      : (index + (event.shiftKey ? -1 : 1) + stops.length) % stops.length;
    event.preventDefault();
    (stops[next] ?? box).focus();
  };
  const onEscape = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || document.documentElement.classList.contains(ROTATE_ON_CLASS)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (opts.dismissible !== false) closeModal();
  };
  document.addEventListener('keydown', onTab);
  if (opts.closeOnEscape || opts.dismissible === false) document.addEventListener('keydown', onEscape, true);
  return () => {
    document.removeEventListener('keydown', onTab);
    document.removeEventListener('keydown', onEscape, true);
  };
}

/**
 * Open a centred modal containing `content` and return the backdrop. The dialog
 * blocks the covered game controls and keeps focus inside. Tapping the dimmed
 * backdrop closes it unless `dismissible: false`. Opening a new dialog closes the
 * first. `floating: true` leaves the grounds usable beside click-through cards.
 *
 * `onRemove` runs when closeModal takes the dialog down, whoever called it: a dock tab or
 * another dialog opening close it without telling the page (#617).
 * A `fullScreen` dialog takes over the viewport and returns to its originating
 * screen when closed. The caller owns its header, scroll area and actions.
 *
 * With `screen: true` the modal is a nav *screen* instead of a dialog: it is
 * confined to the screen region (HUD and nav stay visible and usable), it
 * replaces any other open screen, and it is closed with closeScreen().
 *
 * With `region: true` a dialog stays a dialog (it sits over the open screen and
 * closeModal() closes it) but is laid out in the screen region like a screen
 * (#203): the HUD and nav stay whole and tappable, and a nav tap closes it.
 *
 * Screens and region dialogs are framed (#336): the box holds still and only
 * its content scrolls, so a header row never scrolls away. A dialog (or a
 * sheet) gets a ✕ in its corner with `closeButton: true`. `key` is a screen's nav destination (see
 * openScreen).
 *
 * A dialog comes in (#606): its dim fades and its card grows from --nrl-pop. One that takes
 * another dialog's place is marked `data-swap` and cuts in, so the dim does not blink. `cut: true`
 * leaves the entrance out for good: the player page (a drill-in from a list) and the facility
 * popup (it rises by itself).
 */
export function openModal(
  content: HTMLElement,
  opts: ModalOptions = {},
): HTMLElement {
  ensureStyles();
  if (opts.fullScreen) {
    closeModal();
    const root = getRoot();
    const previousFocus = opts.restoreFocus ?? (document.activeElement as HTMLElement | null);
    openModalEl = content;
    openModalRemoved = opts.onRemove ?? null;
    root.appendChild(content);
    const uncover = coverModalBackground(root, content, true);
    releaseModalFocus = () => {
      uncover();
      if (previousFocus && previousFocus.isConnected) restoreFocusWhenUncovered(previousFocus);
    };
    emitDialogChange();
    return content;
  }
  const framed = opts.screen === true || opts.region === true;
  const box = el(
    'div',
    { class: `nrl-modal${framed ? ' nrl-modal-framed' : ''}${opts.class ? ` ${opts.class}` : ''}` },
    framed ? el('div', { class: 'nrl-modal-scroll' }, content) : content,
  );
  // Clicks inside the modal box must not bubble to the backdrop's close handler.
  box.addEventListener('click', (e) => e.stopPropagation());

  // A ✕ in the corner (#195) for a dialog that asks for one. Sheets close from
  // the dock (their tab, or CLUB), so they take one only with closeButton: true.
  const wantsX = opts.closeButton === true;
  if (wantsX) {
    const x = button('✕', () => (opts.screen ? closeScreen() : closeModal()), { class: 'nrl-screen-x' });
    x.setAttribute('aria-label', 'Close');
    box.classList.add('nrl-modal-has-x');
    box.prepend(x);
  }

  if (opts.screen) {
    const backdrop = el(
      'div',
      { class: 'nrl-modal-backdrop nrl-screen-backdrop', onClick: () => closeScreen() },
      box,
    );
    return openScreen(backdrop, opts.onRemove, opts.key);
  }

  const swap = dialogOpen() || closedThisFrame;
  closeModal();
  const backdrop = el(
    'div',
    { class: opts.region ? 'nrl-modal-backdrop nrl-dialog-region' : 'nrl-modal-backdrop' },
    box,
  );
  if (opts.dismissible !== false) backdrop.addEventListener('click', closeModal);
  if (swap) backdrop.setAttribute('data-swap', '');
  if (opts.cut) backdrop.setAttribute('data-cut', '');
  openModalEl = backdrop;
  openModalRemoved = opts.onRemove ?? null;
  const root = getRoot();
  const previousFocus = opts.restoreFocus ?? (document.activeElement as HTMLElement | null);
  root.appendChild(backdrop);
  if (!opts.region && !opts.floating) {
    const uncover = coverModalBackground(root, backdrop, false);
    const stopKeys = containModalKeyboard(box, opts);
    releaseModalFocus = () => {
      stopKeys();
      uncover();
      if (previousFocus && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }
  emitDialogChange();
  return backdrop;
}

/** Whether a dialog (not a screen) is open. */
export function dialogOpen(): boolean {
  return openModalEl !== null && openModalEl.isConnected;
}

/** Call `fn` whenever a dialog opens or closes; screens have their own change events. */
export function onDialogChange(fn: () => void): () => void {
  dialogListeners.add(fn);
  return () => dialogListeners.delete(fn);
}

/** Close the currently open (dialog) modal, if any. Screens use closeScreen(). */
export function closeModal(): void {
  if (openModalEl) {
    if (openModalEl.isConnected && typeof requestAnimationFrame === 'function') {
      closedThisFrame = true;
      requestAnimationFrame(() => { closedThisFrame = false; });
    }
    openModalEl.remove();
    openModalEl = null;
    const removed = openModalRemoved;
    openModalRemoved = null;
    const release = releaseModalFocus;
    releaseModalFocus = null;
    release?.();
    emitDialogChange();
    removed?.();
  }
}

/**
 * Inject the shared pixel-UI stylesheet once. Idempotent: checks for an existing
 * <style id> before injecting so scene switches / re-mounts don't duplicate it.
 */
export function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
  listenForPress();
}

let pressListening = false;
/**
 * iOS Safari applies :active on a touch only once something listens for touchstart (#604).
 * One passive listener on the document, from here and from the title, which is up first.
 * The buzz under a tap (haptics.ts) starts listening with it.
 */
export function listenForPress(): void {
  if (pressListening || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
  pressListening = true;
  listenForHaptics();
  document.addEventListener('touchstart', () => {}, { passive: true });
}

/**
 * Hover and press fills (SuperCOOKED): a raised control a shade lighter, the orange a shade
 * lighter. The stylesheet below writes them as --nrl-raised-hover / --nrl-accent-hover; the
 * title, whose sheet is up before this one, reads them from here.
 */
export const HOVER_FILL = { raised: '#233050', accent: '#ff8540' } as const;

/** Motion (#597): every entrance and transition in src/ui takes its time, curve and travel from these. */
const MOTION_TOKENS = `--nrl-dur-press: 120ms;
  --nrl-dur-hit: 40ms;
  --nrl-dur-fast: 150ms;
  --nrl-dur-sheet: 180ms;
  --nrl-ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --nrl-ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
  --nrl-rise: 12px;
  --nrl-pop: 0.97;
  --nrl-press: 0.97;
  --nrl-play-press: 0.92;`;
// The one reduced-motion rule (#597): travel and scale go, the fade stays. A keyframe that
// moves does it by --nrl-rise (calc() for up, left and part-way), so it needs no rule of its own.
// --nrl-play-press is the set-play tile's harder tap (#825); it flattens with the other scales.
const REDUCED_MOTION = '@media (prefers-reduced-motion: reduce) { :root { --nrl-rise: 0px; --nrl-pop: 1; --nrl-press: 1; --nrl-play-press: 1; } }';
/** The same tokens for the title, whose sheet is up before this one is injected (#604). */
export const MOTION_CSS = `:root { ${MOTION_TOKENS} }
${REDUCED_MOTION}`;

// SuperCOOKED (docs/specs/ui-supercooked.md; the layout rules are still Broadcast
// Quiet's, docs/specs/ui-broadcast-quiet.md): navy sheets over the grounds, an ink
// dock, Oswald caps for labels and buttons, Inter for body text, JetBrains Mono for
// money, the clock and small numbers, Archivo Black for titles and big numbers, one
// orange primary a screen. Every
// interactive/visible element opts back into pointer-events (the #ui-root
// container is pointer-events:none). Font sizes are rem, 1rem = 16px at Normal:
// Settings › Text size scales the root (index.html, ui/textSize.ts, #371), so a new
// rule sizes its text in rem too (13px is 0.8125rem) and boxes around text in em
// or with room to grow.
/** The shared stylesheet (exported for tests). */
export const CSS = `
:root {
  --nrl-safe-t: env(safe-area-inset-top, 0px);
  --nrl-safe-r: env(safe-area-inset-right, 0px);
  --nrl-safe-b: env(safe-area-inset-bottom, 0px);
  --nrl-safe-l: env(safe-area-inset-left, 0px);
  /* SuperCOOKED tokens (docs/specs/ui-supercooked.md §2); the colours are tokens.ts's. */
  --nrl-ink: ${T.ink};
  --nrl-navy: ${T.navy};
  --nrl-panel: ${T.panel};
  --nrl-raised: ${T.raised};
  --nrl-button: ${T.button};
  --nrl-line: ${T.line};
  --nrl-me: ${T.me};
  --nrl-sheet: ${T.sheet};
  --nrl-text: ${T.text};
  --nrl-text-2: ${T.text2};
  --nrl-muted: ${T.muted};
  --nrl-accent: ${T.accent};
  --nrl-on-accent: ${T.onAccent};
  --nrl-pos: ${T.pos};
  --nrl-neg: ${T.neg};
  --nrl-alert: ${T.alert};
  --nrl-win: ${T.win};
  --nrl-injured: ${T.injured};
  --nrl-bench: ${T.bench};
  --nrl-out: ${T.out};
  --nrl-fit-good: ${T.fitGood};
  --nrl-fit-ok: ${T.fitOk};
  --nrl-fit-bad: ${T.fitBad};
  --nrl-home: ${T.home};
  --nrl-away: ${T.away};
  --nrl-star-empty: ${T.starEmpty};
  /* A dialog's and a player card's edge, a shade up from --nrl-line. */
  --nrl-line-2: #2c3757;
  /* Hover and press fills: a raised control a shade lighter, the orange a shade lighter. */
  --nrl-raised-hover: ${HOVER_FILL.raised};
  --nrl-accent-hover: ${HOVER_FILL.accent};
  /* The outline button's 1px edge. */
  --nrl-outline: rgba(255, 255, 255, 0.3);
  --nrl-shadow-chip: 0 4px 14px rgba(0, 0, 0, 0.35);
  --nrl-shadow-tray: 0 6px 20px rgba(0, 0, 0, 0.4);
  --nrl-shadow-modal: 0 12px 40px rgba(0, 0, 0, 0.45);
  --nrl-f-label: 'Oswald', 'Arial Narrow', system-ui, sans-serif;
  --nrl-f-body: 'Inter', system-ui, sans-serif;
  --nrl-f-num: 'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace;
  --nrl-f-display: 'Archivo Black', 'Arial Black', system-ui, sans-serif;
  ${MOTION_TOKENS}
}
${REDUCED_MOTION}
.nrl-panel, .nrl-btn, .nrl-modal, .nrl-modal-backdrop, .nrl-dock, .nrl-screen {
  font-family: var(--nrl-f-body);
  box-sizing: border-box;
}
#ui-root input, #ui-root select, #ui-root textarea { font: inherit; }
/* A field you type in is never under 16px (#609): below that iOS Safari zooms the page into it on
   focus and leaves it zoomed. The rule above out-ranks a field's own font-size, so the floor goes
   here; rem, so it still follows Settings › Text size. The match lab's panel is a dense desk tool
   and keeps its small fields. */
#ui-root :is(input:is([type="text"], [type="search"], [type="number"]), input:not([type]), textarea, select):not(.nrl-lab *) { font-size: max(1rem, 16px); }
/* Money, the clock, ratings and small numbers in JetBrains Mono (SuperCOOKED §3.4). */
.nrl-num { font-family: var(--nrl-f-num); font-weight: 500; font-variant-numeric: tabular-nums; }
/* Titles, scores, a stat tile's number, the finish: Archivo Black in caps. */
.nrl-display { font-family: var(--nrl-f-display); font-weight: 400; text-transform: uppercase; letter-spacing: -0.02em; }
/* A raised tile inside a sheet. */
.nrl-panel {
  pointer-events: auto;
  background: var(--nrl-raised);
  color: var(--nrl-text);
  border-radius: 14px;
  padding: 8px 10px;
}
/* Buttons (SuperCOOKED §4): secondary by default (raised, white); one orange primary a
   screen (.nrl-btn-primary); outline (.nrl-btn-outline, a 1px white edge at 30%);
   destructive keeps the secondary fill with an amber label, never orange. */
.nrl-btn {
  pointer-events: auto;
  cursor: pointer;
  font-family: var(--nrl-f-label);
  font-weight: 700;
  font-size: 0.9375rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--nrl-text);
  background: var(--nrl-button);
  border: 0;
  border-radius: 10px;
  padding: 0 14px;
  margin: 0;
  min-height: 44px; /* #18: phone tap target */
  min-width: 44px;
  line-height: 1.1;
  white-space: nowrap;
  transition: background-color var(--nrl-dur-press) ease;
}
/* ── Press (#604) ─────────────────────────────────────────────────────────
   A touch has no hover: a tap left :hover on what it touched, so every :hover in src/ui sits
   in a (hover: hover) and (pointer: fine) block. A press shows under the finger instead, on
   :active: the control's hover fill, and a button or a small tile shrinks to --nrl-press (1
   under reduced motion). It eases in and snaps back on release, so a control measured just
   after a tap is its whole size. Each hover rule below has its :active twin. */
@media (hover: hover) and (pointer: fine) { .nrl-btn:hover:not(:disabled) { background: var(--nrl-raised-hover); } }
.nrl-btn:active:not(:disabled) {
  background: var(--nrl-raised-hover);
  transform: scale(var(--nrl-press));
  transition: background-color var(--nrl-dur-press) ease, transform var(--nrl-dur-press) var(--nrl-ease-out);
}
/* A set play (#825): the tile shrinks the frame the finger lands, and the move is done
   inside 100ms. --nrl-play-press is 1 under reduced motion, so the fill stays and the scale goes. */
.nrl-btn.nrl-mo-tray-play:active:not(:disabled),
.nrl-btn.nrl-mo-tray-play[data-pressed]:not(:disabled) {
  transform: scale(var(--nrl-play-press));
  transition: transform var(--nrl-dur-hit) var(--nrl-ease-out), background-color var(--nrl-dur-hit) ease;
}
/* The browser's own tap box goes (the presses above replace it), and a control's label can't be
   long-press selected, pop a callout or double-tap zoom. Fields, the Guide and News stay selectable. */
#ui-root, #ui-root * { -webkit-tap-highlight-color: transparent; }
#ui-root :is(button, [role="button"], summary, .nrl-dock, .nrl-seg, .nrl-toast, .nrl-ladder-rival) {
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  touch-action: manipulation;
}
/* Tiles and chips that are not .nrl-btn shrink like one; full-width rows only take their fill. */
:is(.nrl-lineup-tile, .nrl-lineup-play, button.nrl-club-home-row, .nrl-kit-swatch, button.nrl-finance-contracts,
  button.nrl-league-chip, .nrl-tray-picks:not(:disabled), .nrl-tray-hand, .nrl-tray-in-play,
  .nrl-toast:not(.nrl-toast-action), .nrl-mo-coach, .nrl-mo-scoreboard):active {
  transform: scale(var(--nrl-press));
  transition: transform var(--nrl-dur-press) var(--nrl-ease-out);
}
/* Rows that had no press at all: the players in Drills and the Kit bag, a drill, a board goal. */
:is(.nrl-drills-drill, .nrl-drills-player, .nrl-kit-player, .nrl-board-goal-row):active:not(:disabled, [aria-disabled="true"]) { background: var(--nrl-raised-hover); }
/* A row's fill lets go over --nrl-dur-press, as a button's does, instead of blinking off. Only the
   fill: a scale still snaps back, so a box measured just after a tap is whole. */
:where(.nrl-lineup-row, .nrl-next-card, button.nrl-fixture-row, .nrl-ladder-rival td, .nrl-rival-row, .nrl-row.nrl-card-open,
  button.nrl-finance-contracts, .nrl-drills-drill, .nrl-drills-player, .nrl-kit-player, .nrl-board-goal-row) {
  transition: background-color var(--nrl-dur-press) ease;
}
.nrl-btn:focus-visible { outline: 2px solid var(--nrl-accent); outline-offset: 2px; }
.nrl-btn.nrl-btn-primary { background: var(--nrl-accent); color: var(--nrl-on-accent); }
@media (hover: hover) and (pointer: fine) { .nrl-btn.nrl-btn-primary:hover:not(:disabled) { background: var(--nrl-accent-hover); } }
.nrl-btn.nrl-btn-primary:active:not(:disabled) { background: var(--nrl-accent-hover); }
.nrl-btn.nrl-btn-outline { background: transparent; box-shadow: inset 0 0 0 1px var(--nrl-outline); }
@media (hover: hover) and (pointer: fine) { .nrl-btn.nrl-btn-outline:hover:not(:disabled) { background: rgba(255, 255, 255, 0.06); } }
.nrl-btn.nrl-btn-outline:active:not(:disabled) { background: rgba(255, 255, 255, 0.06); }
.nrl-btn.nrl-btn-danger { background: var(--nrl-button); color: var(--nrl-neg); }
@media (hover: hover) and (pointer: fine) { .nrl-btn.nrl-btn-danger:hover:not(:disabled) { background: var(--nrl-raised-hover); } }
.nrl-btn.nrl-btn-danger:active:not(:disabled) { background: var(--nrl-raised-hover); }
/* Armed (#612): a two-tap Sell or Release asking again, on every screen that asks: still amber on
   navy (destructive is never orange, SuperCOOKED §3.3), now with the amber tint and edge of a pill. */
.nrl-btn.nrl-btn-armed, .nrl-btn.nrl-btn-armed:hover:not(:disabled), .nrl-btn.nrl-btn-armed:active:not(:disabled) {
  background: rgba(255, 138, 61, 0.16); color: var(--nrl-neg); box-shadow: inset 0 0 0 1px rgba(255, 138, 61, 0.6);
}
/* Disabled stays visible and says why (SuperCOOKED §3.2): the control drops to half, the reason is
   the label, the title or a .nrl-btn-why line in amber. A primary keeps its orange at 45%; one that
   carries its reason inside (.nrl-btn-why) takes the raised fill instead, so the amber line reads. */
.nrl-btn:disabled { cursor: default; opacity: 0.5; }
.nrl-btn.nrl-btn-primary:disabled { opacity: 0.45; }
.nrl-btn.nrl-btn-primary:disabled:has(.nrl-btn-why:not([hidden])) { background: var(--nrl-raised); color: var(--nrl-text-2); opacity: 1; }
.nrl-btn-why { font-family: var(--nrl-f-body); font-size: 0.6875rem; font-weight: 600; letter-spacing: 0; text-transform: none; color: var(--nrl-neg); }
.nrl-btn-why[hidden] { display: none; }
/* The reason under a disabled control, as its own line (SuperCOOKED §3.2). */
.nrl-why { font-size: 0.75rem; font-weight: 600; line-height: 1.3; color: var(--nrl-neg); }
/* One selected-chip look everywhere (sorts, filters, tabs inside a sheet, presets): white, navy
   text (SuperCOOKED §3.8). Orange only for a screen's main switch (.nrl-seg-main, below).
   The selection wins over hover (a mouse) and over a press. */
.nrl-btn.nrl-sort-active, .nrl-btn.nrl-sort-active:hover:not(:disabled), .nrl-btn.nrl-sort-active:active:not(:disabled),
.nrl-btn[data-active], .nrl-btn[data-active]:hover:not(:disabled), .nrl-btn[data-active]:active:not(:disabled),
.nrl-seg > .nrl-btn[aria-pressed="true"], .nrl-seg > .nrl-btn[aria-pressed="true"]:hover:not(:disabled), .nrl-seg > .nrl-btn[aria-pressed="true"]:active:not(:disabled),
.nrl-seg > .nrl-btn[aria-selected="true"], .nrl-seg > .nrl-btn[aria-selected="true"]:hover:not(:disabled), .nrl-seg > .nrl-btn[aria-selected="true"]:active:not(:disabled) {
  background: var(--nrl-text);
  color: var(--nrl-on-accent);
}
.nrl-seg.nrl-seg-main > .nrl-btn:is([aria-pressed="true"], [aria-selected="true"]),
.nrl-seg.nrl-seg-main > .nrl-btn:is([aria-pressed="true"], [aria-selected="true"]):hover:not(:disabled),
.nrl-seg.nrl-seg-main > .nrl-btn:is([aria-pressed="true"], [aria-selected="true"]):active:not(:disabled) {
  background: var(--nrl-accent);
  color: var(--nrl-on-accent);
}
/* Segmented control: the sub-navigation inside a sheet. A panel track with a 1px edge. */
.nrl-seg {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px;
  background: var(--nrl-panel);
  box-shadow: inset 0 0 0 1px var(--nrl-line);
  border-radius: 10px;
  flex: 0 0 auto;
  max-width: 100%;
  overflow-x: auto;
  scrollbar-width: none;
}
.nrl-seg::-webkit-scrollbar { display: none; }
/* A track too long for its room scrolls; the cut side fades, so the row reads as going on (#611, watchSeg). */
.nrl-seg[data-cut] { -webkit-mask-image: var(--nrl-seg-cut); mask-image: var(--nrl-seg-cut); }
.nrl-seg[data-cut="end"] { --nrl-seg-cut: linear-gradient(to left, transparent, #000 24px); }
.nrl-seg[data-cut="start"] { --nrl-seg-cut: linear-gradient(to right, transparent, #000 24px); }
.nrl-seg[data-cut="both"] { --nrl-seg-cut: linear-gradient(to right, transparent, #000 24px, #000 calc(100% - 24px), transparent); }
.nrl-seg > .nrl-btn {
  flex: 0 0 auto;
  min-height: 38px;
  min-width: 0;
  padding: 0 14px;
  border-radius: 8px;
  background: transparent;
  color: var(--nrl-text-2);
  font-size: 1rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  /* #604: the pill and the label change in the same frame (a fading pill left navy text on navy). */
  transition-property: none;
}
@media (hover: hover) and (pointer: fine) { .nrl-seg > .nrl-btn:hover:not(:disabled) { background: rgba(255, 255, 255, 0.06); } }
.nrl-seg > .nrl-btn:active:not(:disabled) { background: rgba(255, 255, 255, 0.06); transition-property: transform; }
.nrl-seg > .nrl-btn:is([aria-pressed="true"], [aria-selected="true"]) { font-weight: 700; }
@media (pointer: coarse) { .nrl-seg > .nrl-btn { min-height: 44px; } }
/* A small caps label (column heads, section titles). Oswald's own line is 1.3 even at its 88% (fonts.css);
   1.2 is the line Barlow Condensed gave these, so a heading row keeps its height. */
.nrl-label {
  font-family: var(--nrl-f-label);
  line-height: 1.2;
  font-weight: 600;
  font-size: 0.8125rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--nrl-muted);
}
.nrl-pos { color: var(--nrl-pos); }
.nrl-neg { color: var(--nrl-neg); }
.nrl-attn { color: var(--nrl-accent); }
.nrl-muted { color: var(--nrl-muted); }
/* Your row in a table or list: the raised fill and a 3px accent bar inset on its left (SuperCOOKED §2). */
.nrl-me { background: var(--nrl-me); box-shadow: inset 3px 0 0 var(--nrl-accent); }
/* A name that may be 24 letters with no space (#616): it breaks inside its box, never past it. */
.nrl-name-wrap { min-width: 0; overflow-wrap: anywhere; }

/* ── Dock (the only navigation): status · tabs · PLAY WEEK ───────────────── */
.nrl-dock-wrap {
  pointer-events: none;
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 0 calc(12px + var(--nrl-safe-r)) max(12px, var(--nrl-safe-b)) calc(12px + var(--nrl-safe-l));
  z-index: 55;
}
.nrl-dock {
  pointer-events: auto;
  position: relative;
  height: 64px;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 0 8px 0 14px;
  border-radius: 16px;
  /* Ink (SuperCOOKED §4): darker than the sheets above it, with the sheets' 1px edge. */
  background: rgba(5, 7, 13, 0.97);
  box-shadow: inset 0 0 0 1px var(--nrl-line), var(--nrl-shadow-chip);
  color: var(--nrl-text);
  box-sizing: border-box;
}
.nrl-dock-status { display: flex; align-items: center; flex: 0 0 auto; }
.nrl-dock-status:empty { display: none; }
.nrl-dock-statusbox {
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 0 14px 0 0;
  min-height: 44px;
  background: none;
  border: 0;
  color: inherit;
  text-align: left;
  cursor: default;
}
.nrl-dock-money { font-family: var(--nrl-f-num); font-size: 0.9375rem; font-weight: 700; line-height: 1.2; white-space: nowrap; transition: color var(--nrl-dur-fast) ease; }
.nrl-dock-week { font-family: var(--nrl-f-num); font-size: 0.625rem; font-weight: 500; letter-spacing: 0.06em; color: var(--nrl-muted); white-space: nowrap; }
/* #351 H2: under 20 weeks of runway the money goes amber, under 8 red; N12.5 in debt is red with its tag. */
.nrl-dock-money.nrl-money-low { color: var(--nrl-fit-ok); }
.nrl-dock-money.nrl-money-short, .nrl-dock-money.nrl-money-negative { color: var(--nrl-neg); }
.nrl-dock-money.nrl-flash-up { color: var(--nrl-pos); }
.nrl-dock-money.nrl-flash-down { color: var(--nrl-neg); }
.nrl-hud-debt { margin-left: 4px; padding: 0 4px; border-radius: 6px; font-family: var(--nrl-f-label); font-size: 0.6875rem; letter-spacing: 0.06em; text-transform: uppercase; background: var(--nrl-out); color: #fff; vertical-align: 1px; }
.nrl-dock-divider { width: 1px; height: 36px; background: var(--nrl-line); margin-right: 6px; flex: 0 0 auto; }
/* Short of room (#344), PLAY WEEK's sub-line gives way first (its flex-shrink, below), then the
   tabs, whose labels ellipsize down to 44px. PLAY WEEK itself never goes under its label. */
.nrl-dock-tabs { display: flex; align-items: center; gap: 2px; min-width: 0; flex: 0 1 auto; }
.nrl-dock-tabs > .nrl-btn {
  position: relative;
  flex: 0 1 auto;
  min-width: 44px; /* #389: CLUB, the shortest label, was 43 wide at Normal and 40 at Large */
  justify-content: center;
  height: 44px;
  padding: 0 12px;
  border-radius: 10px;
  background: transparent;
  color: var(--nrl-text-2);
  font-size: 1rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  overflow: hidden;
  /* The open tab's fill, label colour and bar change in the same frame (as .nrl-seg's, #604): a fading
     fill showed the orange label and bar on no fill for its first frames. A press still shrinks. */
  transition-property: none;
}
@media (hover: hover) and (pointer: fine) { .nrl-dock-tabs > .nrl-btn:hover:not(:disabled) { background: rgba(255, 255, 255, 0.05); } }
.nrl-dock-tabs > .nrl-btn:active:not(:disabled) { background: rgba(255, 255, 255, 0.05); }
/* The open sheet's tab (aria-current); the marker wins over hover and a press. */
.nrl-dock-tabs > .nrl-btn[aria-current="page"], .nrl-dock-tabs > .nrl-btn[aria-current="page"]:hover:not(:disabled), .nrl-dock-tabs > .nrl-btn[aria-current="page"]:active:not(:disabled),
.nrl-dock-tabs > .nrl-btn[aria-expanded="true"], .nrl-dock-tabs > .nrl-btn[aria-expanded="true"]:hover:not(:disabled), .nrl-dock-tabs > .nrl-btn[aria-expanded="true"]:active:not(:disabled) {
  background: var(--nrl-raised);
  color: var(--nrl-accent);
  font-weight: 700;
}
/* #344: and a 2px accent bar under its label (SuperCOOKED §4), a shape that still reads without the
   colour (WCAG 1.4.1). The label ellipsizes, so the bar sits in its 5px of bottom padding (the margin
   takes it back). */
.nrl-nav-label { position: relative; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-bottom: 5px; margin-bottom: -5px; }
.nrl-dock-tabs > .nrl-btn[aria-current="page"] .nrl-nav-label::after, .nrl-dock-tabs > .nrl-btn[aria-expanded="true"] .nrl-nav-label::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  border-radius: 1px;
  background: var(--nrl-accent);
}
/* The bar draws out from the middle of the tab just opened. The fill and the label still change in
   one frame (#604), and the bar is laid out whole from the start: only its paint grows. */
@media (prefers-reduced-motion: no-preference) {
  .nrl-dock-tabs > .nrl-btn:is([aria-current="page"], [aria-expanded="true"]) .nrl-nav-label::after { animation: nrl-nav-bar var(--nrl-dur-sheet) var(--nrl-ease-out); }
}
@keyframes nrl-nav-bar { from { transform: scaleX(0.3); } }
/* ▴'s room (#607): a closed tab holds the width its label gains with ▴, so opening a sheet never
   moves the next tab. It sits after the alert dot (the dot stays by its label) and takes the tab's
   6px gap back; an open tab's own ▴ takes its place. Large and Larger have no room to spare for it
   (nor has a dock of 620px or less, below): there ▴ takes room on the open tab only, as it did. */
.nrl-nav-room { order: 1; flex: 0 0 auto; margin-left: -6px; white-space: pre; visibility: hidden; }
.nrl-dock-tabs > .nrl-btn:has(.nrl-nav-caret) > .nrl-nav-room, html[data-text-size] .nrl-nav-room { display: none; }
/* An alert: an 8px dot after the label (the count is in its spoken label). */
.nrl-nav-dot { width: 8px; height: 8px; border-radius: 4px; background: var(--nrl-alert); flex: 0 0 auto; }
.nrl-dock-spacer { flex: 1 1 auto; min-width: 4px; }
/* 10000, not 100: shrink is shared by flex-shrink × width, so at 100 the tabs still took 1% of it, and at
   667 Larger a long opponent's sub-line ("v Woolloomooloo · home") cost OFFICE ▴ 1px and its label an
   ellipsis. Now their share is under a pixel until PLAY WEEK is down to its label. */
.nrl-dock-play { position: relative; display: flex; align-items: stretch; flex: 0 10000 auto; height: 50px; }
.nrl-dock-play:empty { display: none; }
.nrl-dock-play-group { display: flex; align-items: stretch; border-radius: 10px; overflow: hidden; background: var(--nrl-accent); color: var(--nrl-on-accent); }
.nrl-dock-play-group > .nrl-btn {
  min-height: 50px;
  border-radius: 0;
  background: transparent;
  color: var(--nrl-on-accent);
}
@media (hover: hover) and (pointer: fine) { .nrl-dock-play-group > .nrl-btn:hover:not(:disabled) { background: rgba(255, 255, 255, 0.18); } }
/* The orange is the group's, so PLAY WEEK pressed shrinks the whole of it (#604); its buttons only take the fill. */
.nrl-dock-play-group > .nrl-btn:active:not(:disabled) { background: rgba(255, 255, 255, 0.18); transform: none; }
.nrl-dock-play-group:has(> .nrl-dock-advance:active:not(:disabled)) {
  transform: scale(var(--nrl-press));
  transition: transform var(--nrl-dur-press) var(--nrl-ease-out);
}
/* Navy inside the orange: the accent ring was orange on orange, and the group's overflow cut it off. */
.nrl-dock-play-group > .nrl-btn:focus-visible { outline-color: var(--nrl-on-accent); outline-offset: -4px; }
/* One orange button a screen (SuperCOOKED §3.1): while an open sheet or dialog has its own primary,
   PLAY WEEK turns navy (raised, white) until it closes. It still plays the week. */
#ui-root:has(> :is(.nrl-screen-region, .nrl-modal-backdrop) .nrl-btn-primary:not(:disabled):not([hidden])) .nrl-dock-play-group { background: var(--nrl-raised); color: var(--nrl-text); }
#ui-root:has(> :is(.nrl-screen-region, .nrl-modal-backdrop) .nrl-btn-primary:not(:disabled):not([hidden])) .nrl-dock-play-group > .nrl-btn { color: var(--nrl-text); }
#ui-root:has(> :is(.nrl-screen-region, .nrl-modal-backdrop) .nrl-btn-primary:not(:disabled):not([hidden])) .nrl-dock-play-group > .nrl-btn:focus-visible { outline-color: var(--nrl-accent); }
.nrl-dock-advance { display: flex; flex-direction: column; justify-content: center; align-items: flex-start; padding: 0 16px; max-width: 15rem; }
/* A decision due this advance (#1378, club-dock.md rule 2): PLAY WEEK reads ANSWER 1 FIRST, red with
   white text, under any sheet or dialog too (it is the one thing to do next). */
.nrl-dock-play-group:has(> .nrl-dock-advance-answer),
#ui-root:has(> :is(.nrl-screen-region, .nrl-modal-backdrop) .nrl-btn-primary:not(:disabled):not([hidden])) .nrl-dock-play-group:has(> .nrl-dock-advance-answer) { background: var(--nrl-alert); color: #fff; }
.nrl-dock-play-group > .nrl-btn.nrl-dock-advance-answer,
#ui-root:has(> :is(.nrl-screen-region, .nrl-modal-backdrop) .nrl-btn-primary:not(:disabled):not([hidden])) .nrl-dock-play-group > .nrl-btn.nrl-dock-advance-answer { color: #fff; }
.nrl-dock-play-group > .nrl-btn.nrl-dock-advance-answer:focus-visible { outline-color: #fff; }
.nrl-dock-advance-label { font-family: var(--nrl-f-label); font-size: 1.1875rem; font-weight: 700; letter-spacing: 0.04em; line-height: 1; white-space: nowrap; }
/* One line (#344): it may break anywhere, so its narrowest is a letter and PLAY WEEK's narrowest is its
   label; shrinking stops there and nothing runs under ▾. What doesn't fit is cut at a word. */
.nrl-dock-advance-sub {
  display: block;
  max-height: 1.3em;
  overflow: hidden;
  white-space: normal; /* not the button's nowrap */
  overflow-wrap: anywhere;
  text-align: left;
  font-family: var(--nrl-f-body);
  font-size: 0.75rem;
  font-weight: 500;
  letter-spacing: 0;
  text-transform: none;
  max-width: 100%;
  line-height: 1.3;
}
.nrl-dock-advance-sub:empty, .nrl-dock-advance-sub[hidden] { display: none; }
/* 44 wide, a finger's width on every phone (#371, from #381's check: it was 40, and 34 at 667). */
.nrl-btn.nrl-hud-menu-toggle { width: 44px; min-width: 44px; padding: 0; font-size: 0.875rem; border-left: 1px solid rgba(11, 18, 32, 0.25); }
.nrl-btn.nrl-hud-stop { width: auto; padding: 0 14px; border-left: 1px solid rgba(11, 18, 32, 0.25); font-size: 1rem; }
.nrl-hud-stop[hidden], .nrl-hud-menu-toggle[hidden] { display: none; }
/* N10.2: while a multi-week advance runs the button is a progress line, not a faded button. */
.nrl-dock-play-group > .nrl-btn.nrl-hud-progress:disabled { opacity: 1; cursor: default; }
/* #350 H1: decisions waiting, a count on the play button (the chip top-left says what they are). */
.nrl-hud-alert {
  display: inline-block;
  min-width: 18px;
  margin-left: 6px;
  padding: 0 5px;
  border-radius: 9px;
  background: var(--nrl-alert);
  color: #fff;
  font-family: var(--nrl-f-num);
  font-size: 0.75rem;
  line-height: 18px;
  text-align: center;
  vertical-align: 2px;
}
/* #44: the ▾ menu: multi-week advances, over the dock's right end. */
.nrl-hud-menu {
  position: absolute;
  bottom: calc(100% + 8px);
  right: 0;
  z-index: 11;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 11rem;
  padding: 6px;
  background: var(--nrl-navy);
  border-radius: 12px;
  box-shadow: inset 0 0 0 1px var(--nrl-line), var(--nrl-shadow-tray);
  /* #606: out of the ▾ under its bottom right corner. It is shown by taking [hidden] off, which
     starts the entrance again each time; closing is a cut. */
  transform-origin: bottom right;
  animation: nrl-fade-in var(--nrl-dur-fast) var(--nrl-ease-out), nrl-pop-in var(--nrl-dur-fast) var(--nrl-ease-out);
}
.nrl-hud-menu[hidden] { display: none; }
.nrl-hud-menu-item { width: 100%; text-align: left; }
/* #350: the menu rises into the screen region, so while it is open the dock goes above a
   region dialog (100): over a decision card, a tap on ×4 weeks must not answer it. */
.nrl-dock-wrap:has(.nrl-hud-menu:not([hidden])) { z-index: 101; }
/* Keep the debt tag available to screen readers while the phone strip shows the signed balance. */
@media (max-width: 960px) {
  .nrl-hud-debt { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
}
/* Large and Larger text (#371): the tabs close up so all five, ▴ and an alert dot stay whole.
   Up to 900px, not 760 (#344): at 844×390 with the notch's insets Large clipped them too.
   Larger: no gap and no tracking between them, 18px more. */
@media (max-width: 900px) {
  html[data-text-size] .nrl-dock-tabs > .nrl-btn { padding: 0 5px; gap: 3px; letter-spacing: 0.02em; }
  html[data-text-size] .nrl-dock-advance { padding: 0 8px; }
  html[data-text-size="larger"] .nrl-dock-tabs { gap: 0; }
  html[data-text-size="larger"] .nrl-dock-tabs > .nrl-btn { letter-spacing: 0; }
}
/* A narrow phone (667px): tighter tabs and side padding. */
@media (max-width: 760px) {
  .nrl-dock { padding: 0 6px 0 10px; }
  .nrl-dock-statusbox { padding-right: 8px; }
  .nrl-dock-tabs > .nrl-btn { padding: 0 8px; font-size: 0.875rem; letter-spacing: 0.04em; }
  .nrl-dock-advance { padding: 0 10px; }
  .nrl-dock-advance-label { font-size: 1rem; }
  /* Larger at 667 (#344): 24px back from the dock's padding, so PLAY WEEK and five whole tabs fit. */
  html[data-text-size="larger"] .nrl-dock { padding: 0 4px 0 8px; }
  html[data-text-size="larger"] .nrl-dock-statusbox { padding-right: 6px; }
  html[data-text-size="larger"] .nrl-dock-tabs > .nrl-btn { padding: 0 4px; }
  html[data-text-size="larger"] .nrl-dock-advance { padding: 0 6px; }
  /* With Office active, let its tab keep the room it needs for the larger label and marker. */
  html[data-text-size="larger"] .nrl-dock:has([data-nav-more]:is([aria-expanded="true"], [aria-current="page"])) .nrl-dock-advance-sub {
    width: 0; min-width: 100%; white-space: nowrap; text-overflow: ellipsis;
  }
  /* Larger at 667: an alert dot in its tab's corner, as at 620 and under. After the label it took 14px, so an open
     OFFICE ▴ with unread news was cut (webkit portrait, dock 667×375 larger: it failed only when the news had a dot). */
  html[data-text-size="larger"] .nrl-dock-tabs > .nrl-btn > .nrl-nav-dot { position: absolute; top: 5px; right: 3px; }
}
/* ▴'s room is 12px of air after each label (#607), so on a phone at Normal the tabs give some of
   their padding back and what fitted before still does: a decisions count on PLAY WEEK inside the
   notch's insets at 844, RESUME MATCH with one at 667. */
@media (min-width: 761px) and (max-width: 900px) { .nrl-dock-tabs > .nrl-btn { padding: 0 6px; } }
@media (min-width: 621px) and (max-width: 760px) { .nrl-dock-tabs > .nrl-btn { padding: 0 5px; letter-spacing: 0.03em; } }
@media (max-width: 620px) {
  .nrl-dock-advance-sub, .nrl-dock-week-total { display: none; }
  .nrl-nav-room { display: none; }
  /* TRAINING and MATCHDAY (#1377) are longer than the old labels: 568 at Normal closes the tabs up. */
  .nrl-dock-tabs > .nrl-btn { padding: 0 5px; letter-spacing: 0.02em; }
  /* An alert dot in its tab's corner, not after the label (#344: 11px a tab back at 568). */
  .nrl-dock-tabs > .nrl-btn > .nrl-nav-dot { position: absolute; top: 5px; right: 5px; }
}
/* Two rows (#344), the money and PLAY WEEK over the five tabs, which share the width: upright in a
   narrow window at any text size (375×667 and 320×568 with a mouse; a phone held upright shows the
   rotate card), and up to 620px at Large and Larger, which don't fit one row there. ▴ goes (the bar
   marks the open tab). */
@media (max-width: 620px) {
  html[data-text-size] .nrl-dock { height: auto; flex-wrap: wrap; row-gap: 4px; padding-top: 4px; padding-bottom: 4px; }
  html[data-text-size] .nrl-dock-divider { display: none; }
  html[data-text-size] .nrl-dock-tabs { order: 1; flex: 1 1 100%; gap: 0; }
  /* Shared by their labels, not evenly (#1377): MATCHDAY takes the room SQUAD and CLUB don't need. */
  html[data-text-size] .nrl-dock-tabs > .nrl-btn { flex: 1 1 auto; padding: 0 2px; font-size: 0.75rem; letter-spacing: 0.02em; }
  html[data-text-size] .nrl-nav-caret { display: none; }
}
@media (max-width: 560px) {
  html .nrl-dock { height: auto; flex-wrap: wrap; row-gap: 4px; padding: 6px; }
  html .nrl-dock-statusbox { padding: 0 0 0 6px; }
  html .nrl-dock-advance { padding: 0 8px; }
  .nrl-dock-divider { display: none; }
  .nrl-dock-tabs { order: 1; flex: 1 1 100%; gap: 0; }
  .nrl-dock-tabs > .nrl-btn { flex: 1 1 auto; padding: 0 2px; font-size: 0.75rem; letter-spacing: 0.02em; }
  .nrl-nav-caret { display: none; }
}

/* ── Office: the pop-up sheet over a dimmed grounds view ─────────────────── */
.nrl-office-dim {
  pointer-events: auto;
  position: fixed;
  inset: 0;
  background: rgba(5, 7, 13, 0.35);
  z-index: 54;
  animation: nrl-fade-in var(--nrl-dur-sheet) var(--nrl-ease-out); /* #606: in with its sheet */
}
.nrl-office-dim[hidden], .nrl-nav-sheet[hidden] { display: none; }
.nrl-nav-sheet {
  pointer-events: auto;
  position: fixed;
  left: calc(12px + var(--nrl-safe-l));
  right: calc(12px + var(--nrl-safe-r));
  bottom: calc(var(--nrl-nav-h, 0px) + 8px);
  max-width: 1180px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  /* Clear of the status bar too (--nrl-safe-t): at Large text on a 320×568 phone the eleven
     tiles overflow, and without it the sheet's top row sat in the band under the notch. */
  max-height: calc(100vh - var(--nrl-nav-h, 0px) - 20px - var(--nrl-safe-t, 0px));
  max-height: calc(100dvh - var(--nrl-nav-h, 0px) - 20px - var(--nrl-safe-t, 0px));
  overflow-y: auto;
  overscroll-behavior: contain;
  box-sizing: border-box;
  padding: 10px 12px;
  background: var(--nrl-sheet);
  border-radius: 16px;
  box-shadow: inset 0 0 0 1px var(--nrl-line), var(--nrl-shadow-tray);
  z-index: 56;
  animation: nrl-sheet-up var(--nrl-dur-sheet) var(--nrl-ease-out);
}
.nrl-nav-sheet > .nrl-btn {
  min-height: 64px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 2px;
  padding: 0 12px;
  background: var(--nrl-panel);
  box-shadow: inset 0 0 0 1px var(--nrl-line);
  border-radius: 14px;
  text-align: left;
  text-transform: none;
  letter-spacing: 0;
  overflow: hidden;
}
@media (hover: hover) and (pointer: fine) { .nrl-nav-sheet > .nrl-btn:hover:not(:disabled) { background: var(--nrl-raised-hover); } }
.nrl-nav-sheet > .nrl-btn:active:not(:disabled) { background: var(--nrl-raised-hover); }
.nrl-nav-sheet > .nrl-btn[aria-current="page"] { box-shadow: inset 0 0 0 2px var(--nrl-accent); }
/* #344: the tab's bar, under an open tile's name too. */
.nrl-nav-sheet > .nrl-btn[aria-current="page"] .nrl-office-name { position: relative; padding-bottom: 5px; }
.nrl-nav-sheet > .nrl-btn[aria-current="page"] .nrl-office-name::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  border-radius: 1px;
  background: var(--nrl-accent);
}
.nrl-office-name { font-family: var(--nrl-f-label); font-size: 1.125rem; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--nrl-text); }
.nrl-office-status { font-family: var(--nrl-f-body); font-size: 0.75rem; font-weight: 400; color: var(--nrl-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.nrl-office-status[data-attn] { color: var(--nrl-accent); }
/* SuperCOOKED 50: "OFFICE" over the tiles; a tile that wants you has an orange edge and dot as well as its orange line. */
.nrl-office-head { grid-column: 1 / -1; display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 2px 2px 0; }
.nrl-office-title { font-family: var(--nrl-f-display); font-size: 1.25rem; letter-spacing: -0.02em; text-transform: uppercase; color: var(--nrl-text); }
.nrl-office-note { font-size: 0.75rem; color: var(--nrl-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nrl-nav-sheet > .nrl-btn:has(.nrl-office-status[data-attn]) { position: relative; box-shadow: inset 0 0 0 1px var(--nrl-accent); }
.nrl-nav-sheet > .nrl-btn:has(.nrl-office-status[data-attn])::after { content: ''; position: absolute; top: 10px; right: 10px; width: 8px; height: 8px; border-radius: 50%; background: var(--nrl-accent); }
/* A short phone (956×330, 568×320): the tiles need the room; CLUB on its tab says where you are. */
@media (max-height: 360px) { .nrl-office-head { display: none; } }
.nrl-office-status:empty { display: none; }
/* ⚙, top right (#1377, club-dock.md): Guide, Settings and Save & quit, opposite the resource strip and
   as tall as it. Its menu drops under it, over any sheet; the tap area reaches 44px past the drawn button. */
.nrl-gear { position: fixed; top: calc(8px + var(--nrl-safe-t)); right: calc(12px + var(--nrl-safe-r)); z-index: 57; pointer-events: auto; }
.nrl-gear[hidden], .nrl-gear-menu[hidden] { display: none; }
body.nrl-match-active .nrl-gear { display: none; }
.nrl-btn.nrl-gear-btn {
  position: relative; width: 40px; min-width: 40px; min-height: 32px; height: 32px; padding: 0; border-radius: 10px;
  background: rgba(5, 7, 13, .97); box-shadow: inset 0 0 0 1px var(--nrl-line), var(--nrl-shadow-chip);
  font-family: var(--nrl-f-body); font-size: 1.125rem; letter-spacing: 0; color: var(--nrl-text);
}
.nrl-btn.nrl-gear-btn::after { content: ''; position: absolute; inset: -6px -4px; }
.nrl-btn.nrl-gear-btn[aria-expanded="true"] { box-shadow: inset 0 0 0 2px var(--nrl-accent), var(--nrl-shadow-chip); }
.nrl-gear-menu {
  position: absolute; top: calc(100% + 6px); right: 0; display: flex; flex-direction: column; gap: 4px; min-width: 11rem; padding: 6px;
  background: var(--nrl-navy); border-radius: 12px; box-shadow: inset 0 0 0 1px var(--nrl-line), var(--nrl-shadow-tray);
  transform-origin: top right;
  animation: nrl-fade-in var(--nrl-dur-fast) var(--nrl-ease-out), nrl-pop-in var(--nrl-dur-fast) var(--nrl-ease-out);
}
.nrl-gear-item { width: 100%; justify-content: flex-start; text-align: left; }
/* ✉, beside ⚙ (#1378): opens the inbox. A plain ✉; a red pill, "✉ 1 TO ANSWER", while a decision waits. */
.nrl-gear { display: flex; align-items: flex-start; gap: 8px; }
.nrl-btn.nrl-inbox-btn {
  position: relative; width: auto; min-width: 40px; min-height: 32px; height: 32px; padding: 0 10px; border-radius: 10px;
  background: rgba(5, 7, 13, .97); box-shadow: inset 0 0 0 1px var(--nrl-line), var(--nrl-shadow-chip);
  font-family: var(--nrl-f-body); font-size: 1.125rem; letter-spacing: 0; color: var(--nrl-text); white-space: nowrap;
}
.nrl-btn.nrl-inbox-btn[hidden] { display: none; }
.nrl-btn.nrl-inbox-btn::after { content: ''; position: absolute; inset: -6px -4px; }
.nrl-btn.nrl-inbox-btn[aria-current="page"] { box-shadow: inset 0 0 0 2px var(--nrl-accent), var(--nrl-shadow-chip); }
.nrl-btn.nrl-inbox-btn[data-inbox-pending] {
  background: var(--nrl-alert); color: #fff; box-shadow: var(--nrl-shadow-chip);
  font-family: var(--nrl-f-label); font-size: 0.9375rem; font-weight: 700; letter-spacing: 0.04em;
}
.nrl-btn.nrl-inbox-btn[data-inbox-pending][aria-current="page"] { box-shadow: inset 0 0 0 2px #fff, var(--nrl-shadow-chip); }
/* The resource strip gives the corner its room: ⚙, and ✉ as wide as it is drawn (nav.ts publishes
   --nrl-inbox-w, its width and the gap, so the red pill takes what it needs at any text size). */
body:has(.nrl-inbox-btn:not([hidden])) .nrl-resource-strip { max-width: calc(100vw - 76px - var(--nrl-inbox-w, 48px) - var(--nrl-safe-l) - var(--nrl-safe-r)); }
@media (max-height: 400px) {
  .nrl-gear { top: calc(4px + var(--nrl-safe-t)); }
  .nrl-btn.nrl-gear-btn, .nrl-btn.nrl-inbox-btn { min-height: 28px; height: 28px; }
}
@media (max-height: 340px) {
  .nrl-gear { top: calc(2px + var(--nrl-safe-t)); }
  .nrl-btn.nrl-gear-btn, .nrl-btn.nrl-inbox-btn { min-height: 24px; height: 24px; line-height: 1; }
  .nrl-btn.nrl-gear-btn, .nrl-btn.nrl-inbox-btn { font-size: 0.9375rem; }
  .nrl-btn.nrl-inbox-btn[data-inbox-pending] { font-size: 0.8125rem; padding: 0 8px; }
}
.nrl-nav-sheet > .nrl-btn.nrl-office-locked { cursor: default; opacity: 0.55; }
/* A tile for another kind of career (Supporters outside the club loop, #987). */
.nrl-nav-sheet > .nrl-btn[hidden] { display: none; }
.nrl-office-locked .nrl-office-status { white-space: normal; }
/* Four rows of tiles (a club loop career's Sponsors is the thirteenth, #1023) on a phone on its side:
   closer and a little shorter, still over 44px, so the last row shows whole above the dock. */
@media (max-height: 420px) and (min-width: 561px) {
  .nrl-nav-sheet.nrl-nav-sheet-four { gap: 6px; padding: 8px 12px; }
  .nrl-nav-sheet.nrl-nav-sheet-four > .nrl-btn { min-height: 50px; gap: 0; }
  .nrl-nav-sheet.nrl-nav-sheet-four .nrl-office-head { display: none; }
}
@media (max-width: 560px) { .nrl-nav-sheet { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
/* The rise every sheet, popup and match card comes in on (the match and report stylesheets use it too). */
@keyframes nrl-sheet-up { from { opacity: 0; transform: translateY(var(--nrl-rise)); } }

.nrl-summary-pick { display: flex; gap: 0.5rem; align-items: center; justify-content: space-between; }
.nrl-summary-pick .nrl-btn { min-height: 44px; }

.nrl-opportunities-modal { max-width: min(520px, calc(100vw - 24px)); max-height: calc(100dvh - 110px); overflow: auto; }
.nrl-opportunities { padding: 16px; overflow-wrap: anywhere; }
.nrl-opportunities h2 { margin: 0 0 10px; font-size: 1.25rem; }
.nrl-opportunities p, .nrl-opportunities li { font-size: .875rem; line-height: 1.4; }
.nrl-opportunities li + li { margin-top: 10px; }
.nrl-opportunities-list { display: grid; gap: 12px; }
/* SEASON ▸ Events (#1377): the list as a sheet; with the club loop on it heads the Missions columns. */
.nrl-events-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); align-content: start; gap: 8px; overflow-wrap: anywhere; }
.nrl-events-body p, .nrl-events-list p { font-size: .8125rem; line-height: 1.35; margin: 4px 0 8px; }
.nrl-events-list .nrl-opportunity { padding: 8px 10px; }
.nrl-events-empty { color: var(--nrl-muted); }
.nrl-opportunity { padding: 12px; border: 1px solid var(--nrl-line); border-radius: 10px; }
.nrl-opportunity h3 { margin: 0; font-size: 1rem; }
.nrl-opportunity p { margin: 8px 0; }
.nrl-opportunities .nrl-decisions-actions { flex-wrap: wrap; }
.nrl-opportunities .nrl-btn { white-space: normal; height: auto; min-height: 44px; }
.nrl-rotate-card [data-portrait-cards] { min-height: 44px; }
/* 620 and under (568×320): no room for the word beside the money, which the dock's tabs need (webkit portrait, dock text sizes). */

/* ── Modal ───────────────────────────────────────────────────────────── */
.nrl-modal-backdrop {
  pointer-events: auto;
  position: fixed;
  inset: 0;
  background: rgba(5, 7, 13, 0.6);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
}
.nrl-modal {
  pointer-events: auto;
  position: relative;
  background: var(--nrl-navy);
  color: var(--nrl-text);
  border-radius: 18px;
  box-shadow: inset 0 0 0 1px var(--nrl-line-2), var(--nrl-shadow-modal);
  padding: 14px 16px;
  max-width: min(90vw, 480px);
  max-height: 85vh;
  max-height: 85dvh; /* #206: Safari's toolbars */
  overflow: auto;
  overscroll-behavior: contain;
  box-sizing: border-box;
  font-size: 0.875rem;
}
/* A dialog comes in (#606): its dim fades and its card, which fades with the dim it sits in, grows
   from --nrl-pop about its centre. --nrl-dur-fast, not a sheet's time: the week summary is up after
   every PLAY WEEK. Not a sheet (it rises, .nrl-screen-region below), not a dialog that takes
   another's place ([data-swap]: the dim must not blink) and not one opened with cut (the player
   page, the facility popup). There is no exit: closing is a cut. */
.nrl-modal-backdrop:not(.nrl-screen-backdrop):not([data-swap]):not([data-cut]) { animation: nrl-fade-in var(--nrl-dur-fast) var(--nrl-ease-out); }
.nrl-modal-backdrop:not(.nrl-screen-backdrop):not([data-swap]):not([data-cut]) > .nrl-modal { animation: nrl-pop-in var(--nrl-dur-fast) var(--nrl-ease-out); }
@keyframes nrl-fade-in { from { opacity: 0; } }
@keyframes nrl-pop-in { from { transform: scale(var(--nrl-pop)); } }
.nrl-modal h2 { font-family: var(--nrl-f-display); font-size: 1.125rem; font-weight: 400; letter-spacing: -0.02em; text-transform: uppercase; line-height: 1.15; }
.nrl-modal h3 { font-family: var(--nrl-f-label); line-height: 1.2; font-size: 0.8125rem; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--nrl-muted); }

/* ── Sheets (the layering rule above openScreen in dom.ts) ───────────────
   A screen is a navy sheet above the dock: top 12, sides 12, bottom 88 on a
   phone. Long lists scroll inside it; its header row holds still. */
:root { --nrl-hud-h: 0px; --nrl-nav-h: 0px; }
.nrl-screen-region {
  pointer-events: auto;
  position: fixed;
  left: calc(12px + var(--nrl-safe-l));
  right: calc(12px + var(--nrl-safe-r));
  top: calc(var(--nrl-hud-h, 0px) + 12px + var(--nrl-safe-t));
  bottom: calc(var(--nrl-nav-h, 0px) + 12px + var(--nrl-toast-lift, 0px));
  max-width: 1180px;
  margin: 0 auto;
  z-index: 50;
  box-sizing: border-box;
  animation: nrl-sheet-up var(--nrl-dur-sheet) var(--nrl-ease-out);
}
/* #605: a sheet taking another's place is there at once. Rising from nothing, it let the
   grounds flash through on every tab and segment switch. */
.nrl-screen-region[data-swap] { animation: none; }
/* What is under its header fades up instead, on a sheet that is already solid, so the switch reads
   as one move. Opacity only, from part-way: no box moves and nothing waits for it. Under reduced
   motion it stays a cut. :where() so a part with an entrance of its own keeps it. */
@media (prefers-reduced-motion: no-preference) {
  :where(.nrl-screen-region[data-settle] > :not(.nrl-screen-head, .nrl-modal), .nrl-screen-region[data-settle] > .nrl-modal > .nrl-modal-scroll > :not(.nrl-screen-head, .nrl-news-head, .nrl-kit-head, :has(> :is(.nrl-screen-head, .nrl-news-head, .nrl-kit-head))),
    .nrl-screen-region[data-settle] > .nrl-modal > .nrl-modal-scroll > :has(> :is(.nrl-screen-head, .nrl-news-head, .nrl-kit-head)) > :not(.nrl-screen-head, .nrl-news-head, .nrl-kit-head)) {
    animation: nrl-settle var(--nrl-dur-fast) var(--nrl-ease-out);
  }
}
@keyframes nrl-settle { from { opacity: 0.35; } }
.nrl-screen-backdrop { background: transparent; padding: 0; display: flex; align-items: stretch; justify-content: stretch; }
.nrl-screen-backdrop .nrl-modal {
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  border-radius: 16px;
  background: var(--nrl-sheet);
  box-shadow: inset 0 0 0 1px var(--nrl-line), var(--nrl-shadow-tray);
  padding: 10px 14px;
}
/* A region dialog (#203): above the sheets, the dock still whole and tappable below it. */
.nrl-dialog-region {
  top: var(--nrl-hud-h, 0px);
  bottom: calc(var(--nrl-nav-h, 0px) + var(--nrl-toast-lift, 0px));
  padding: calc(12px + var(--nrl-safe-t)) calc(12px + var(--nrl-safe-r)) 12px calc(12px + var(--nrl-safe-l));
  background: rgba(5, 7, 13, 0.35);
}
.nrl-dialog-region .nrl-modal {
  /* Fit inside the region rather than the viewport. */
  max-height: 100%;
  width: min(100%, 640px);
  max-width: none;
  border-radius: 16px;
}
/* #336: a framed box (sheets, region dialogs) holds still and only its content
   scrolls, so the header row is always on screen. A child that sets
   flex: 1 1 auto and min-height: 0 fills the box and scrolls inside itself. */
.nrl-modal.nrl-modal-framed { display: flex; flex-direction: column; overflow: hidden; }
.nrl-modal-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
}
/* Player of the Match (#203): a card, not a wall; taps beside it reach Back to Club. */
.nrl-potm-backdrop { pointer-events: none; background: transparent; }
.nrl-potm-backdrop .nrl-modal { pointer-events: auto; }
/* The ✕: 36×36 on the raised fill, top-right of a dialog (sheets close from the dock). */
.nrl-screen-x {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 1;
  width: 36px;
  min-width: 36px;
  height: 36px;
  min-height: 36px;
  padding: 0;
  border-radius: 8px;
  font-family: var(--nrl-f-body);
  font-size: 0.9375rem;
  line-height: 1;
}
.nrl-screen-x::after { content: ''; position: absolute; inset: -4px; } /* a 44px hit area */
.nrl-modal-has-x > :not(.nrl-screen-x) > h2:first-child,
.nrl-modal-has-x > .nrl-modal-scroll > * > h2:first-child { padding-right: 44px; }
/* In a screen's header row the ✕ sits in line, at the right end. */
.nrl-screen-head .nrl-screen-x { position: relative; top: auto; right: auto; flex: 0 0 auto; }

/* ── Screen frame (#336): the sheet itself, for screens built on screenHead ── */
.nrl-screen {
  display: flex;
  flex-direction: column;
  background: var(--nrl-sheet);
  color: var(--nrl-text);
  border-radius: 16px;
  box-shadow: inset 0 0 0 1px var(--nrl-line), var(--nrl-shadow-tray);
  padding: 10px 14px;
  overflow: hidden;
  box-sizing: border-box;
  font-size: 0.8125rem;
}
.nrl-screen-head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 8px;
  flex: 0 0 auto;
  min-width: 0;
  min-height: 44px;
}
/* Centred, not on the baseline (#413): a line that wraps to two stays inside the 44px row (one sits within a pixel of where the baseline put it). */
.nrl-screen-titles { flex: 0 1 auto; display: flex; align-items: center; gap: 10px; }
.nrl-screen-title {
  font-family: var(--nrl-f-display);
  font-weight: 400;
  font-size: 1.125rem;
  letter-spacing: -0.02em;
  text-transform: uppercase;
  line-height: 1.1;
  color: var(--nrl-text);
  white-space: nowrap;
}
/* The line beside the title keeps a few words' width (#371) and wraps to two lines rather than cut a
   word; the titles never shrink under it (#413: their least is the title, the tabs and the line's
   longest word or 6.5em), so on a narrow phone or at a larger text size the controls give way and scroll. */
.nrl-screen-sub {
  font-size: 0.8125rem;
  line-height: 1.3;
  color: var(--nrl-text-2);
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  min-width: 6.5em;
  flex: 0 1 auto;
}
.nrl-screen-titles .nrl-screen-sub { margin: 0; }
/* The titles take the squeeze first (their shrink weighted far past the controls'), so the controls
   give way and scroll only once the line is at its least. */
.nrl-screen .nrl-screen-head > .nrl-screen-titles { flex-shrink: 100; }
.nrl-screen .nrl-screen-head > .nrl-screen-tools { flex-shrink: 1; }
/* The controls: one row that scrolls sideways when the phone is narrow. Pushed
   right with a margin, not justify-content: an overflowing flex-end row spills
   off its start, where it cannot be scrolled to. */
.nrl-screen-tools {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  overflow-x: auto;
  scrollbar-width: none;
}
.nrl-screen-tools::-webkit-scrollbar { display: none; }
.nrl-screen-tools > * { flex: 0 0 auto; }
.nrl-screen-tools > :first-child { margin-left: auto; }
.nrl-screen-label { color: var(--nrl-muted); line-height: 1.2; font-family: var(--nrl-f-label); font-size: 0.8125rem; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
.nrl-screen-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 8px;
  align-content: start;
}
/* A list with more below (#610, hintScroll): its foot fades out. A tap row deep (44px), so the
   fade reaches the last whole row's words where the list ends between rows: 20px fell on the
   empty top of the next row and showed nothing. A list of close lines sets less
   (--nrl-scroll-fade). Under a third of a short box, which keeps it off a sticky header.
   A still cue: it does not animate. */
.nrl-scroll-more {
  -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - min(var(--nrl-scroll-fade, 44px), 30%)), transparent);
  mask-image: linear-gradient(to bottom, #000 calc(100% - min(var(--nrl-scroll-fade, 44px), 30%)), transparent);
}
.nrl-screen-empty {
  color: var(--nrl-muted);
  padding: 24px;
  text-align: center;
}
/* An empty state (SuperCOOKED §4, parts.ts emptyState): a title in caps and one line. */
.nrl-empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 16px; border-radius: 12px; background: var(--nrl-panel); box-shadow: inset 0 0 0 1px var(--nrl-line); text-align: center; }
.nrl-empty-title { font-family: var(--nrl-f-label); font-size: 0.9375rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--nrl-text); }
.nrl-empty-line { font-size: 0.75rem; line-height: 1.4; color: var(--nrl-muted); }
/* A table in a sheet: Oswald column heads, 1px row rules, numbers in Mono. */
.nrl-table { width: 100%; border-collapse: collapse; font-size: 0.8125rem; }
.nrl-table th {
  font-family: var(--nrl-f-label);
  font-size: 0.8125rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--nrl-muted);
  text-align: left;
  padding: 4px 6px;
  white-space: nowrap;
  position: sticky;
  top: 0;
  background: var(--nrl-navy);
  z-index: 1;
}
.nrl-table td { padding: 0 6px; height: 30px; border-top: 1px solid var(--nrl-line); white-space: nowrap; }
.nrl-table td.nrl-num, .nrl-table th.nrl-num { text-align: right; }
/* Back to the screen this one opened from: "◂ SQUAD". */
.nrl-btn.nrl-back { min-height: 36px; padding: 0 10px; font-size: 0.875rem; border-radius: 8px; }
@media (pointer: coarse) { .nrl-btn.nrl-back { min-height: 44px; } }

/* ── Toasts (ui:notify, #339): one at a time, in a lane over no control (toasts.ts
   places it: just above the dock at the club, under the score bug in a match) ── */
.nrl-toast-lane {
  pointer-events: none;
  position: fixed;
  top: calc(12px + var(--nrl-safe-t));
  left: 50%;
  transform: translateX(-50%);
  width: min(30rem, calc(100vw - 2rem));
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 60;
}
.nrl-toast-lane[hidden] { display: none; }
.nrl-toast-lane[data-lane="dock"] { top: auto; bottom: calc(var(--nrl-nav-h, 0px) + 20px + var(--nrl-week-receipt-h, 0px)); }
.nrl-toast-lane[data-lane="title"] { top: auto; bottom: calc(12px + var(--nrl-safe-b, 0px)); }
/* A list under the toast keeps room at its foot while it shows (toasts.ts listReserve), so its last row scrolls clear. */
.nrl-toast-reserve::after { content: ''; display: block; flex: 0 0 auto; grid-column: 1 / -1; height: var(--nrl-toast-pad, 0px); }
/* Beside an open dialog (toasts.ts sets the width, and the left when it is the right-hand room): above it, never over it. */
.nrl-toast-lane[data-lane="beside"] { top: auto; bottom: calc(var(--nrl-nav-h, 0px) + 20px); left: calc(12px + var(--nrl-safe-l)); transform: none; justify-content: flex-start; z-index: 101; }
.nrl-toast-lane[data-lane="match"] {
  transform: none;
  justify-content: flex-start;
  left: calc(16px + env(safe-area-inset-left, 0px));
  top: calc(var(--nrl-mo-board, 4rem) + 10px);
  width: min(26rem, calc(100vw - 2rem));
  min-height: 44px;
}
.nrl-toast {
  pointer-events: auto;
  cursor: pointer;
  display: none;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  max-height: 100%;
  box-sizing: border-box;
  padding: 8px 12px;
  border-radius: 12px;
  border-left: 4px solid var(--nrl-muted);
  box-shadow: inset 0 0 0 1px var(--nrl-line), var(--nrl-shadow-chip);
  font-family: var(--nrl-f-body);
  font-size: 0.8125rem;
  font-weight: 500;
  line-height: 1.3;
}
.nrl-toast:first-child { display: flex; }
.nrl-toast-text { overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.nrl-toast-long .nrl-toast-text { -webkit-line-clamp: 4; }
.nrl-toast-more { flex: 0 0 auto; padding: 0 6px; border-radius: 6px; background: var(--nrl-raised); color: var(--nrl-text-2); font-family: var(--nrl-f-num); font-size: 0.75rem; }
.nrl-toast-more:empty { display: none; }
/* SuperCOOKED §4: every toast is ink; its left bar's colour is its kind (info muted, good green,
   alert red). Red is for real problems only; routine stops and confirmations are neutral. */
.nrl-toast:is(.nrl-toast-info, .nrl-toast-success, .nrl-toast-danger) { background: rgba(5, 7, 13, 0.97); color: var(--nrl-text); }
.nrl-toast-info { border-left-color: var(--nrl-muted); }
.nrl-toast-success { border-left-color: var(--nrl-pos); }
.nrl-toast-danger { border-left-color: var(--nrl-alert); }
/* A line in the coach's voice: his tag, then the line in italics. */
.nrl-toast-coach { flex: 0 0 auto; align-self: flex-start; margin-top: 1px; padding: 1px 6px; border-radius: 6px; background: var(--nrl-text-2); color: var(--nrl-on-accent); font-family: var(--nrl-f-label); font-size: 0.625rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }
.nrl-toast[data-from="coach"] .nrl-toast-text { font-style: italic; color: #e6e9ef; }
.nrl-toast-danger .nrl-toast-text::before { content: '! '; font-weight: 700; }
.nrl-toast-in { animation: nrl-toast-in var(--nrl-dur-fast) var(--nrl-ease-out); }
@keyframes nrl-toast-in { from { opacity: 0; transform: translateY(calc(var(--nrl-rise) / -3)); } }

/* ── Update bar (N7, #181): a new build is waiting; never during a match ── */
.nrl-store-update .nrl-btn { min-width: 44px; min-height: 44px; }
body:has(.nrl-release-notes) .nrl-store-update { display: none; }
.nrl-update-toast {
  pointer-events: auto;
  position: fixed;
  right: calc(12px + var(--nrl-safe-r));
  top: calc(12px + var(--nrl-safe-t));
  z-index: 60;
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: min(94vw, 460px);
  background: rgba(5, 7, 13, 0.97);
  color: var(--nrl-text);
  border-radius: 12px;
  box-shadow: inset 0 0 0 1px var(--nrl-line), var(--nrl-shadow-chip);
  /* A toast (01): the info bar on the left, the line in the body face; Reload and Later are its two buttons. */
  border-left: 4px solid var(--nrl-muted);
  padding: 4px 4px 4px 12px;
  font-family: var(--nrl-f-body);
  font-weight: 500;
  font-size: 0.8125rem;
  line-height: 1.3;
  white-space: nowrap;
}
.nrl-update-toast .nrl-btn { flex: 0 0 auto; }
.nrl-modal.nrl-release-notes { width: min(90vw, 620px); max-width: 100%; line-height: 1.35; }
.nrl-release-notes ul { padding-left: 1.4em; margin: 8px 0; }
.nrl-release-notes li { margin-bottom: 4px; }
.nrl-release-notes .nrl-btn, .nrl-btn.nrl-all-changes { min-height: 44px; min-width: 44px; }
.nrl-whats-new .nrl-btn-primary { float: right; }
body:has(.nrl-release-notes) .nrl-update-toast,
body.nrl-match-active .nrl-modal-backdrop:has(.nrl-whats-new),
body.nrl-match-active .nrl-update-toast { display: none; }

/* ── Short screens ──────────────────────────────────────────────────────
   Keep more room for content between the resource strip and dock, with the
   dock's controls still large enough to tap. */
@media (max-height: 400px) {
  .nrl-dock-wrap { padding-bottom: max(8px, var(--nrl-safe-b)); }
  .nrl-dock { height: 56px; }
  .nrl-dock-play { height: 46px; }
  .nrl-dock-play-group > .nrl-btn { min-height: 46px; }
  .nrl-screen-region { top: calc(var(--nrl-hud-h, 0px) + 4px + var(--nrl-safe-t)); bottom: calc(var(--nrl-nav-h, 0px) + 4px + var(--nrl-toast-lift, 0px)); }
  .nrl-screen, .nrl-screen-backdrop .nrl-modal { padding: 4px 12px; }
  .nrl-dialog-region { padding-top: calc(6px + var(--nrl-safe-t)); padding-bottom: 4px; }
  .nrl-screen-head { margin-bottom: 4px; }
  .nrl-nav-sheet { bottom: calc(var(--nrl-nav-h, 0px) + 6px); }
}
/* 956×330 (Safari's toolbars up on a 16 Pro Max): four whole rows on the list sheets too (#336's
   leftover; Squad, Lineup, Recruit, Contracts, a rival's squad). Text keeps its size and taps stay
   44: the room comes from the dock's frame (52, PLAY WEEK 44), the gaps round a sheet and its padding. */
@media (max-height: 340px) {
  .nrl-dock-wrap { padding-bottom: max(6px, var(--nrl-safe-b)); }
  .nrl-dock { height: 52px; }
  .nrl-dock-play { height: 44px; }
  .nrl-dock-play-group > .nrl-btn { min-height: 44px; }
  .nrl-screen-region { top: calc(var(--nrl-hud-h, 0px) + 2px + var(--nrl-safe-t)); bottom: calc(var(--nrl-nav-h, 0px) + 1px + var(--nrl-toast-lift, 0px)); }
  .nrl-screen, .nrl-screen-backdrop .nrl-modal { padding: 2px 12px; }
  .nrl-dialog-region { padding-top: calc(4px + var(--nrl-safe-t)); }
  .nrl-table th { padding-top: 2px; padding-bottom: 2px; }
}

/* ── The rail: a phone on its side (RAIL_QUERY) ───────────────────────────
   The dock stands down the left: the week, the tabs, then PLAY WEEK at the foot. Its width is
   published as --nrl-rail-w (--nrl-nav-h is just its foot: the home bar's inset), so the strip, the sheets, the Club sheet and the
   toasts start right of it and a sheet runs from under the strip to the foot of the screen. */
:root { --nrl-rail-w: 0px; --nrl-tray-h: 0px; }
@media ${RAIL_QUERY} {
  html:root .nrl-dock-wrap { top: 0; right: auto; bottom: 0; padding: calc(4px + var(--nrl-safe-t)) 0 max(4px, var(--nrl-safe-b)) calc(4px + var(--nrl-safe-l)); }
  html:root .nrl-dock { height: 100%; width: clamp(118px, 18vw, 9.5rem); flex-flow: column nowrap; align-items: stretch; gap: 2px; padding: 6px; }
  html:root .nrl-dock-status { justify-content: center; }
  html:root .nrl-dock-statusbox { min-height: 0; padding: 2px 4px 4px; align-items: center; }
  html:root .nrl-dock-divider { display: none; }
  html:root .nrl-dock-tabs { flex-direction: column; align-items: stretch; order: 0; flex: 0 1 auto; min-height: 0; gap: 2px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; }
  html:root .nrl-dock-tabs::-webkit-scrollbar { display: none; }
  html:root .nrl-dock-tabs > .nrl-btn { flex: 0 0 auto; height: 44px; min-height: 44px; justify-content: flex-start; padding: 0 6px; font-size: 1rem; letter-spacing: 0.02em; }
  html:root .nrl-dock-tabs > .nrl-btn > .nrl-nav-dot { position: absolute; top: 6px; right: 6px; }
  /* Its sheet opens beside the tab, not above it: no ▴ and no room held for one. */
  html:root .nrl-nav-caret, html:root .nrl-nav-room { display: none; }
  html:root .nrl-dock-spacer { flex: 1 1 auto; min-height: 0; }
  html:root .nrl-dock-play { height: auto; flex: 0 0 auto; }
  html:root .nrl-dock-play-group { flex: 1 1 auto; }
  html:root .nrl-dock-play-group > .nrl-btn { min-height: 46px; }
  html:root .nrl-btn.nrl-hud-stop { flex: 0 0 max(44px, 2.65rem); min-width: 44px; padding: 0 3px; font-size: 0.875rem; letter-spacing: 0.02em; }
  html:root .nrl-dock-advance { flex: 1 1 auto; min-width: 44px; max-width: none; padding: 4px 6px; }
  /* The rail takes a bounded slice of the view. Long Play Week labels wrap instead of widening it. */
  html:root .nrl-dock-advance-label { font-size: 1rem; white-space: normal; overflow-wrap: anywhere; min-width: 0; max-width: 100%; line-height: 1.05; }
  /* The sub-line takes PLAY WEEK's width without widening the rail. */
  html:root .nrl-dock-advance-sub { width: 0; min-width: 100%; max-width: none; }
  /* Where the room beside the rail starts (less its 6px gap). With no rail up (the title, a live
     match) it is the usual 12px in from the left inset. */
  html:root { --nrl-rail-x: max(var(--nrl-rail-w), calc(6px + var(--nrl-safe-l))); }
  /* The week menu opens in the space beside the rail, not over its tabs. */
  html:root .nrl-hud-menu {
    position: fixed; left: calc(var(--nrl-rail-x) + 6px); right: auto;
    bottom: max(4px, var(--nrl-safe-b)); max-width: calc(100vw - var(--nrl-rail-x) - 12px - var(--nrl-safe-r));
    max-height: calc(100dvh - 8px - var(--nrl-safe-t) - var(--nrl-safe-b)); overflow-y: auto;
    box-sizing: border-box; transform-origin: bottom left;
  }
  html:root .nrl-resource-strip { left: calc(var(--nrl-rail-x) + 6px); max-width: calc(100vw - 70px - var(--nrl-rail-w) - var(--nrl-safe-r)); }
  html:root body:has(.nrl-inbox-btn:not([hidden])) .nrl-resource-strip { max-width: calc(100vw - 70px - var(--nrl-inbox-w, 48px) - var(--nrl-rail-w) - var(--nrl-safe-r)); }
  /* A card career's tray (cardTray.ts) lies along the foot beside the rail, not on top of it. */
  html:root .nrl-dock-wrap > .nrl-card-tray { position: fixed; left: calc(var(--nrl-rail-x) + 6px); right: calc(6px + var(--nrl-safe-r)); bottom: max(2px, var(--nrl-safe-b)); padding: 0; }
  html:root .nrl-screen-region { left: calc(var(--nrl-rail-x) + 6px); right: calc(6px + var(--nrl-safe-r)); top: calc(var(--nrl-hud-h, 0px) + 4px + var(--nrl-safe-t)); bottom: calc(max(4px, var(--nrl-safe-b)) + var(--nrl-tray-h, 0px) + var(--nrl-toast-lift, 0px)); max-width: none; }
  html:root .nrl-dialog-region { left: var(--nrl-rail-w); padding-left: calc(var(--nrl-rail-x) - var(--nrl-rail-w) + 6px); }
  html:root .nrl-nav-sheet { left: calc(var(--nrl-rail-x) + 6px); right: calc(6px + var(--nrl-safe-r)); bottom: max(4px, var(--nrl-safe-b)); max-height: calc(100dvh - 8px - var(--nrl-safe-t, 0px)); max-width: none; }
  html:root .nrl-placebar {
    top: calc(var(--nrl-hud-h, 0px) + 4px + var(--nrl-safe-t));
    left: calc(var(--nrl-rail-x) + 6px); right: calc(6px + var(--nrl-safe-r));
    transform: none; width: auto; max-width: 600px; margin-inline: auto;
    gap: 6px; flex-wrap: wrap;
  }
  html:root .nrl-toast-lane:is([data-lane="dock"], [data-lane="top"]) {
    left: calc(50% + (var(--nrl-rail-x) - var(--nrl-safe-r)) / 2);
    width: min(30rem, calc(100vw - 1rem - var(--nrl-rail-x) - var(--nrl-safe-r)));
  }
  /* The rail inset only tracks the bottom safe area. Clear the separately mounted
     Card Week tray as well as any week receipt so a toast cannot take a tray tap. */
  html:root .nrl-toast-lane[data-lane="dock"] {
    bottom: calc(max(4px, var(--nrl-nav-h, 0px)) + 20px + max(var(--nrl-tray-h, 0px), var(--nrl-week-receipt-h, 0px)));
  }
  html:root .nrl-toast-lane[data-lane="beside"] { left: calc(var(--nrl-rail-x) + 6px); }
}
/* With little height, keep the ordinary Play Week label to two lines. The tabs can scroll
   independently on an exceptionally short viewport without pushing Play Week off screen. */
@media ${RAIL_QUERY} and (max-height: 340px) {
  html:root .nrl-dock { padding: 2px 4px; gap: 1px; }
  html:root .nrl-dock-tabs { gap: 0; }
  html:root .nrl-dock-statusbox { padding-block: 1px 2px; }
  html:root .nrl-dock-advance { padding-inline: 4px; }
  html:root .nrl-dock-advance-label { font-size: 0.875rem; }
  html:root .nrl-dock-advance-arrow { display: none; }
}
@media ${RAIL_QUERY} and (max-width: 740px) {
  html:root .nrl-dock-advance-label { font-size: 0.875rem; }
  html:root .nrl-dock-advance-sub { white-space: nowrap; text-overflow: ellipsis; }
  html:root .nrl-dock-advance-arrow { display: none; }
  html:root .nrl-btn.nrl-hud-stop { flex: 0 0 44px; min-width: 44px; padding: 0; font-size: 0.875rem; letter-spacing: 0.02em; }
  html:root .nrl-nav-sheet { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  html:root .nrl-nav-sheet > .nrl-btn { padding: 4px 8px; }
  html:root .nrl-office-name { font-size: 1rem; line-height: 1.15; white-space: normal; overflow-wrap: anywhere; }
  /* The Inbox already shows the same alert; keep its spoken count on Play Week too. */
  html:root .nrl-dock-advance-label .nrl-hud-alert {
    position: absolute; width: 1px; height: 1px; min-width: 0; padding: 0; margin: 0;
    overflow: hidden; clip-path: inset(50%);
  }
}
@media ${RAIL_QUERY} and (min-width: 621px) and (max-width: 740px) {
  /* Give the fixture the full rail below the two 44px targets, rather than
     splitting the opponent's name in the narrow half beside the arrow. */
  html:root .nrl-dock-play-group:has([data-rail-fixture]:not([hidden], :empty)) {
    position: relative;
    padding-bottom: calc(1.95rem + 4px);
  }
  html:root .nrl-dock-play-group .nrl-dock-advance > .nrl-dock-advance-sub[data-rail-fixture]:not([hidden], :empty) {
    position: absolute;
    inset-inline: 6px;
    bottom: 4px;
    width: auto;
    min-width: 0;
    max-height: 2.6em;
    white-space: normal;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    pointer-events: none;
  }
}

/* ── News (#45): the ✉ inbox, Needs you then the news (#1378) ─────────────── */
.nrl-news { font-size: 0.8125rem; display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
.nrl-news-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
/* #345: the title and the filters are one row; the feed gets the rest. */
.nrl-news-head { display: flex; align-items: center; gap: 12px; flex: 0 0 auto; min-width: 0; min-height: 44px; margin-bottom: 8px; }
.nrl-news h2 { margin: 0; flex: 0 0 auto; }
.nrl-news-filters { margin-left: auto; }
/* SuperCOOKED 53: the week in small mono caps, then flat rows, each with a dot in its kind's colour. */
.nrl-news h3 { margin: 0; padding: 8px 2px 4px; font-family: var(--nrl-f-num); font-size: 0.625rem; font-weight: 500; letter-spacing: 0.16em; text-transform: uppercase; color: var(--nrl-muted); }
.nrl-news-week:first-child h3 { padding-top: 0; }
.nrl-news-list { overflow-y: visible; }
.nrl-news-item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 38px;
  padding: 4px 0;
  border-bottom: 1px solid var(--nrl-button);
  box-sizing: border-box;
  color: var(--nrl-text);
  font-size: 0.875rem;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.nrl-news-item::before { content: ''; flex: 0 0 8px; height: 8px; border-radius: 50%; background: var(--nrl-muted); } /* the info toast's colour (#339) */
.nrl-news-item.nrl-news-success::before { background: var(--nrl-pos); }
.nrl-news-item.nrl-news-danger::before { background: var(--nrl-alert); }
/* A phone on its side: slimmer rows and week heads, so four whole rows show under the decisions banner. */
@media (max-height: 420px) {
  .nrl-news h3 { padding: 4px 2px 2px; }
  .nrl-news-item { min-height: 32px; padding: 2px 0; }
}
.nrl-news-item > .nrl-btn { margin-left: auto; flex: 0 0 auto; background: transparent; border: 1px solid color-mix(in srgb, var(--nrl-text) 30%, transparent); font-family: var(--nrl-f-label); font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; font-size: 0.75rem; }
/* His lines: no dot; his name as a COACH-style tag, the line in italics (his portrait stays, #482). */
.nrl-news-item:has(> .nrl-coach-line)::before { display: none; }
.nrl-news-item > .nrl-coach-line { flex: 1 1 auto; align-items: flex-start; padding: 4px 0; font-size: 0.875rem; }
.nrl-news-item .nrl-coach-name { display: inline-block; margin-right: 8px; padding: 1px 6px; border-radius: 6px; background: var(--nrl-text-2); color: var(--nrl-navy); font-family: var(--nrl-f-label); font-size: 0.6875rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; vertical-align: 1px; }
.nrl-news-item .nrl-coach-text { font-style: italic; color: var(--nrl-text); }
.nrl-news-empty { margin: 24px 0; text-align: center; color: var(--nrl-muted); }
/* Waiting decisions: one row, however many, with the button to their popup. */
.nrl-news-decisions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 0 0 auto;
  margin: 0 0 8px;
  padding: 0 6px 0 12px;
  min-height: 48px;
  background: color-mix(in srgb, var(--nrl-accent) 10%, transparent); /* SuperCOOKED 53: an orange-tinted ringed banner */
  border: 1px solid color-mix(in srgb, var(--nrl-accent) 45%, transparent);
  border-radius: 12px;
  box-sizing: border-box;
}
.nrl-news-decisions[hidden] { display: none; }
/* Nothing waiting: a quiet line, no banner. */
.nrl-news-decisions[data-news-needs-none] { min-height: 24px; margin-bottom: 2px; background: none; border-color: transparent; padding-left: 2px; }
.nrl-news-decisions[data-news-needs-none] .nrl-news-decisions-text b { color: var(--nrl-muted); }
.nrl-news-decisions-text { flex: 1 1 auto; min-width: 0; color: var(--nrl-text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nrl-news-decisions-text b { font-family: var(--nrl-f-label); font-size: 0.875rem; letter-spacing: 0.06em; color: var(--nrl-accent); margin-right: 12px; }
.nrl-news-answer { flex: 0 0 auto; min-height: 36px; }

/* The decision and deadline sit beside two choice cards, or above them on narrow screens. */
.nrl-event-card { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 12px; padding: 4px 32px 6px 4px; }
.nrl-event-story { display: flex; flex-direction: column; align-items: flex-start; min-width: 0; overflow-wrap: anywhere; }
.nrl-event-head { display: grid; gap: 4px; }
.nrl-event-title { font-family: var(--nrl-f-display); font-size: 1.25rem; text-transform: uppercase; line-height: 1.1; }
.nrl-event-meta { font-size: 0.75rem; color: var(--nrl-muted); line-height: 1.3; }
.nrl-event-text { margin: 6px 0; line-height: 1.35; font-size: 0.8125rem; color: var(--nrl-text); }
.nrl-event-later.nrl-btn { min-height: 44px; margin-top: auto; }
/* From the red PLAY WEEK (#1378): the advance's own way on stands in for Later. */
.nrl-event-proceed.nrl-btn { height: auto; max-width: 100%; white-space: normal; text-align: left; line-height: 1.15; }
.nrl-event-choices { display: grid; grid-template-columns: repeat(2, minmax(0, 148px)); gap: 10px; align-self: start; }
.nrl-event-choice .nrl-cardpart-title { display: block; overflow: visible; }
.nrl-event-choice .nrl-cardpart-pill { padding: 2px 5px; border-radius: 6px; font-family: var(--nrl-f-body); }
.nrl-event-choice:not(:disabled, [aria-disabled="true"]):active { box-shadow: 0 0 0 2px var(--nrl-cardpart-family); }
button.nrl-event-choice:is(:disabled, [aria-disabled="true"]) { cursor: default; }
/* Locked until next season's league is confirmed (#1644): greyed out, the reason left readable. */
.nrl-event-choice[data-state="locked"] .nrl-cardpart-inner > :not(.nrl-cardpart-reason) { filter: grayscale(1); opacity: 0.55; }
@media (hover: hover) and (pointer: fine) {
  .nrl-event-choice:not(:disabled, [aria-disabled="true"]):hover { box-shadow: 0 0 0 2px var(--nrl-cardpart-family); }
}
@media (max-width: 560px) {
  .nrl-event-card { grid-template-columns: minmax(0, 1fr); padding-right: 4px; }
  .nrl-event-story { padding-right: 44px; }
}
/* A full-screen results surface owns the controls until it closes. */
#ui-root:has(> [data-last-match-impact]) > .nrl-toast-lane { display: none; }
/* The decisions popup and Advance Week's ask (#338, #345): a region dialog, one card. */
.nrl-dialog-region .nrl-decisions-modal { width: min(100%, 680px); }
@media ${RAIL_QUERY} and (max-width: 740px) {
  /* The rail takes some of the dialog's width. Share the remainder between the story
     and the two choices so the story's last action doesn't get pushed off the foot. */
  .nrl-decisions-modal .nrl-event-card { grid-template-columns: minmax(0, 1fr) minmax(0, 52%); }
  .nrl-decisions-modal .nrl-event-story { padding-right: 0; }
  .nrl-decisions-modal .nrl-event-choices { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
}
@media (max-height: 400px) {
  .nrl-dialog-region .nrl-choice-modal { padding: 6px 12px; }
  .nrl-event-card { padding-top: 2px; }
  .nrl-event-choices .nrl-event-choice { --nrl-cardpart-height: 174px; }
  .nrl-event-choice .nrl-cardpart-art { min-block-size: 28px; }
  .nrl-event-choice .nrl-cardpart-icon { width: 28px; height: 28px; }
}
@media ${RAIL_QUERY} and (max-height: 340px) {
  .nrl-decisions-modal .nrl-event-choice .nrl-cardpart-art { display: none; }
}
.nrl-decisions h2, .nrl-ask h2 { margin: 0 0 8px; padding-right: 44px; min-height: 36px; display: flex; align-items: center; }
.nrl-decisions-count { font-family: var(--nrl-f-num); font-size: 0.6875rem; font-weight: 500; letter-spacing: 0.2em; text-transform: uppercase; color: var(--nrl-muted); margin: 0 0 6px; min-height: 20px; display: flex; align-items: center; }
.nrl-decisions-note { margin: 0 0 12px; color: var(--nrl-text-2); }
.nrl-decisions-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.nrl-decisions-actions .nrl-btn { flex: 1 1 12rem; }
.nrl-contract-expiry {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: calc(85dvh - 28px); /* The modal's height minus its vertical padding. */
}
.nrl-contract-expiry > :is(h2, p, ul, .nrl-decisions-actions) { margin: 0; }
.nrl-contract-expiry > ul { min-height: 0; max-height: 10rem; overflow-y: auto; }
.nrl-contract-expiry > .nrl-decisions-actions .nrl-btn { flex: 1 1 9rem; }
/* The ask is the confirm dialog (01) with a list: Archivo title, then the outline way on and the primary side by side. */
.nrl-ask h2 { font-size: 1.25rem; }
.nrl-ask .nrl-decisions-actions { flex-wrap: nowrap; margin-top: 12px; }
.nrl-ask .nrl-decisions-actions .nrl-btn { flex: 1 1 0; min-width: 0; white-space: normal; }
.nrl-ask-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.nrl-ask-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; padding: 8px 12px; border-radius: 8px; background: var(--nrl-raised); border-left: 3px solid var(--nrl-bench); font-size: 0.8125rem; }
.nrl-ask-row.nrl-ask-due { border-left-color: var(--nrl-accent); }
.nrl-ask-title { font-family: var(--nrl-f-label); font-size: 1.0625rem; font-weight: 700; }
.nrl-ask-note { color: var(--nrl-text-2); overflow-wrap: anywhere; }
.nrl-ask-due .nrl-ask-note { color: var(--nrl-accent); }
@media (max-height: 500px) {
  .nrl-decisions-count { margin-bottom: 2px; min-height: 0; }
  .nrl-decisions h2, .nrl-ask h2 { margin-bottom: 4px; }
}

/* ── The weekly summary (#368): after each advance, two columns (the squad; the
   money and the board) so a typical week fits a phone on its side unscrolled. ── */
.nrl-dialog-region .nrl-summary-modal { width: min(100%, 660px); border-radius: 18px; padding: 16px 18px; }
.nrl-summary-head { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; margin: 0 0 8px; padding-right: 44px; min-height: 36px; }
.nrl-summary h2 { margin: 0; padding-right: 0; min-height: 0; font-size: 1.5rem; line-height: 1.1; }
.nrl-modal-has-x > .nrl-modal-scroll > .nrl-summary > .nrl-summary-head > h2:first-child { padding-right: 0; }
.nrl-summary-head .nrl-coach-text { font-style: italic; }
.nrl-summary-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); gap: 8px; --nrl-scroll-fade: 24px; }
.nrl-summary-sec { display: flex; flex-direction: column; gap: 4px; min-width: 0; padding: 10px 12px; border-radius: 14px; background: var(--nrl-panel); box-shadow: inset 0 0 0 1px var(--nrl-line); font-size: 0.8125rem; }
.nrl-summary-sec h3 { margin: 0; display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 0.75rem; font-weight: 700; letter-spacing: 0.12em; }
.nrl-summary-sec p { margin: 0; line-height: 1.35; color: var(--nrl-text); overflow-wrap: anywhere; }
.nrl-summary-more summary { min-height: 44px; align-content: center; color: var(--nrl-accent); cursor: pointer; }
.nrl-summary-ln { display: flex; justify-content: space-between; gap: 8px; }
.nrl-summary-val { font-family: var(--nrl-f-num); font-size: 0.75rem; text-align: right; }
.nrl-summary-ln > .nrl-summary-val:not(.nrl-summary-up):not(.nrl-summary-down):not(.nrl-summary-out) { color: var(--nrl-text-2); }
.nrl-summary-none { color: var(--nrl-muted); font-style: italic; }
.nrl-summary-net { font-family: var(--nrl-f-display); font-size: 1.375rem; line-height: 1.15; letter-spacing: -0.02em; text-transform: uppercase; }
.nrl-summary-sec > .nrl-summary-net ~ p { color: var(--nrl-text-2); font-size: 0.75rem; }
.nrl-summary-up { color: var(--nrl-pos); }
.nrl-summary-down { color: var(--nrl-neg); }
.nrl-summary-out { color: #ff6a52; }
.nrl-summary-board .nrl-pill { min-height: 1.25rem; padding: 0 8px; font-size: 0.6875rem; text-transform: none; letter-spacing: 0; }
.nrl-summary-board .nrl-summary-patience { color: var(--nrl-muted); font-size: 0.75rem; }
.nrl-summary .nrl-decisions-actions { margin-top: 10px; justify-content: flex-end; flex-wrap: nowrap; }
.nrl-summary .nrl-decisions-actions .nrl-btn { flex: 0 1 auto; min-height: 46px; padding: 0 20px; }
@media (max-height: 500px), (max-width: 480px) {
  .nrl-dialog-region .nrl-summary-modal { padding: 8px 12px; }
  .nrl-summary-head { margin-bottom: 4px; min-height: 28px; gap: 2px 10px; }
  .nrl-summary h2 { font-size: 1.125rem; }
  .nrl-summary-sec { font-size: 0.75rem; padding: 5px 10px; gap: 1px; border-radius: 12px; }
  .nrl-summary-sec p { line-height: 1.25; }
  .nrl-summary-net { font-size: 1rem; }
  .nrl-summary-cols { gap: 5px; }
  .nrl-summary .nrl-decisions-actions { margin-top: 4px; }
  .nrl-summary .nrl-decisions-actions .nrl-btn { min-height: 44px; }
}

/* ── #370: the Undo toast and the first-visit hints ─────────────────────── */
.nrl-toast.nrl-toast-action { position: relative; cursor: default; max-height: none; padding-top: 0; padding-bottom: 0; padding-right: 4px; gap: 6px; min-height: 52px; }
.nrl-toast-action .nrl-toast-text { flex: 1 1 auto; min-width: 0; -webkit-line-clamp: 3; overflow-wrap: anywhere; }
.nrl-toast-action .nrl-btn { flex: 0 0 auto; min-height: 44px; min-width: 44px; padding: 0 12px; border-radius: 8px; font-size: 0.9375rem; }
.nrl-btn.nrl-toast-btn { background: var(--nrl-toast-action-bg, var(--nrl-accent)); color: var(--nrl-toast-action-ink, var(--nrl-on-accent)); }
.nrl-toast-btn[hidden] { display: none; }
.nrl-btn.nrl-toast-x { width: 44px; padding: 0; font-family: var(--nrl-f-body); }
/* The Undo's countdown (00/01): a 2px bar along the foot, inside the rounded corners (no clipping, so focus
   rings show), that shrinks to nothing as the offer runs out. */
.nrl-toast-timer { position: absolute; left: 12px; right: 12px; bottom: 3px; height: 2px; border-radius: 1px; background: var(--nrl-accent); transform-origin: left center; transition: transform var(--nrl-dur-sheet) linear; pointer-events: none; }
.nrl-hint {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
  /* On a two-column screen (Finance) the hint spans the top instead of taking the first column. */
  grid-column: 1 / -1;
  margin: 0 0 8px;
  padding: 0 0 0 12px;
  min-height: 44px;
  border-radius: 10px;
  background: var(--nrl-raised);
  color: var(--nrl-text-2);
  border-left: 3px solid var(--nrl-accent);
  font-size: 0.8125rem;
  line-height: 1.35;
}
.nrl-hint-text { flex: 1 1 auto; min-width: 0; }
.nrl-btn.nrl-hint-x { flex: 0 0 auto; width: 44px; min-height: 44px; padding: 0; background: transparent; font-family: var(--nrl-f-body); }

/* ── Placement bar (#78): what to do while placing or moving, Build here (#395) and Cancel ── */
.nrl-placebar {
  pointer-events: auto;
  position: fixed;
  left: 50%;
  transform: translateX(-50%);
  top: calc(12px + var(--nrl-safe-t));
  z-index: 46;
  display: flex;
  align-items: center;
  gap: 12px;
  width: max-content;
  max-width: min(94vw, 600px);
  min-height: 56px;
  box-sizing: border-box;
  background: rgba(5, 7, 13, 0.97);
  color: var(--nrl-text);
  border-radius: 16px;
  box-shadow: inset 0 0 0 1px var(--nrl-line), var(--nrl-shadow-chip);
  padding: 4px 6px 4px 14px;
  font-size: 0.8125rem;
}
.nrl-placebar[hidden] { display: none; }
.nrl-placebar-text { flex: 1 1 auto; line-height: 1.35; }
.nrl-placebar-text { color: var(--nrl-text-2); }
.nrl-placebar-text b { font-family: var(--nrl-f-label); font-size: 0.9375rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--nrl-text); margin-right: 6px; }
.nrl-placebar-cancel { flex: 0 0 auto; }
/* Build here · $cost, with the reason underneath when the spot is bad (#395). */
.nrl-btn.nrl-placebar-go { flex: 0 0 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; min-height: 44px; line-height: 1.15; white-space: nowrap; }
.nrl-placebar-go-why { font-family: var(--nrl-f-body); font-size: 0.6875rem; font-weight: 600; letter-spacing: 0; text-transform: none; color: var(--nrl-neg); }
.nrl-placebar-go-why[hidden] { display: none; }
/* Disabled with its reason inside (SuperCOOKED §3.2): the raised fill so the amber line reads; the label dims. */
.nrl-btn.nrl-btn-primary.nrl-placebar-go:disabled { background: var(--nrl-raised); color: var(--nrl-text-2); opacity: 1; }
.nrl-btn.nrl-placebar-go:disabled .nrl-placebar-go-label { opacity: 0.55; }
/* ── Kit & colours (#79), under Office ───────────────────────────────────── */
.nrl-kit { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
.nrl-kit-head { display: flex; align-items: center; gap: 12px; flex: 0 0 auto; min-height: 44px; margin-bottom: 8px; }
.nrl-kit h2 { margin: 0; }
/* SuperCOOKED 55: section heads in Oswald caps, field labels in small mono caps. */
.nrl-kit h3 { margin: 10px 0 4px; font-family: var(--nrl-f-label); font-size: 0.875rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }
.nrl-kit-controls > h3:first-child { margin-top: 0; font-family: var(--nrl-f-num); font-size: 0.625rem; font-weight: 500; letter-spacing: 0.16em; color: var(--nrl-muted); }
.nrl-kit-note { margin: 0; font-size: 0.75rem; color: var(--nrl-muted); }
.nrl-kit-body { display: flex; gap: 20px; flex: 1 1 auto; min-height: 0; }
.nrl-kit-side { display: flex; flex-direction: column; gap: 10px; flex: 0 0 auto; }
/* Each preview its own ringed panel. */
.nrl-kit-preview { display: flex; gap: 8px; align-items: stretch; }
.nrl-kit-preview figure { margin: 0; flex: 1 1 0; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 6px; padding: 8px; border-radius: 14px; background: var(--nrl-panel); border: 1px solid var(--nrl-line); text-align: center; font-family: var(--nrl-f-num); font-size: 0.625rem; font-weight: 500; letter-spacing: 0.16em; text-transform: uppercase; color: var(--nrl-muted); }
/* Rename is the field's own outlined button; Save kit stays the screen's one primary. */
.nrl-kit .nrl-rename-row > .nrl-btn { flex: 0 0 auto; padding: 0 14px; }
.nrl-kit .nrl-btn.nrl-rename-save, .nrl-kit-actions .nrl-btn:not(.nrl-btn-primary) { background: transparent; color: var(--nrl-text); border: 1px solid color-mix(in srgb, var(--nrl-text) 30%, transparent); }
.nrl-kit-sprite { width: 72px; height: 77px; object-fit: contain; image-rendering: pixelated; }
.nrl-kit-portrait { width: 60px; image-rendering: pixelated; }
.nrl-kit-controls { flex: 1 1 16rem; min-width: 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
.nrl-kit-label { font-family: var(--nrl-f-num); font-size: 0.625rem; font-weight: 500; letter-spacing: 0.16em; text-transform: uppercase; color: var(--nrl-muted); margin: 6px 0 4px; }
.nrl-kit-row { display: flex; flex-wrap: wrap; gap: 6px; }
.nrl-kit-row .nrl-seg { flex-wrap: wrap; }
.nrl-kit-swatch {
  pointer-events: auto;
  width: 44px; height: 44px; /* #194: a tap target */
  border: 2px solid rgba(255, 255, 255, 0.15);
  border-radius: 50%;
  cursor: pointer;
}
.nrl-kit-swatch[aria-pressed="true"] { border-color: var(--nrl-navy); box-shadow: 0 0 0 2px var(--nrl-text); }
.nrl-kit-actions { display: flex; flex-wrap: wrap; gap: 8px; flex: 0 0 auto; }
.nrl-kit-actions .nrl-btn { flex: 1 1 auto; }
/* 956×330: smaller figures, so the preview and Save fit beside the controls. */
@media (max-height: 340px) {
  .nrl-kit-head { margin-bottom: 4px; }
  .nrl-kit-side { gap: 6px; }
  .nrl-kit-preview { padding: 4px 8px; }
  .nrl-kit-sprite { width: 48px; height: 52px; }
  .nrl-kit-portrait { width: 42px; image-rendering: auto; }
}
/* Crop the transparent sides of the square match tiles. Leave boots and hair in view. */
.nrl-kit-art-trial .nrl-kit-row .nrl-seg { box-sizing: border-box; }
.nrl-kit-art-trial .nrl-seg > .nrl-kit-pattern { padding-inline: 4px; min-width: 44px; font-size: 0.875rem; letter-spacing: 0.02em; }
.nrl-kit-art-trial .nrl-kit-controls { padding-inline: 4px; }
.nrl-kit-art-trial .nrl-kit-preview figure { justify-content: flex-start; gap: 2px; padding: 4px; }
.nrl-kit-art-trial .nrl-kit-preview figcaption { color: var(--nrl-text); }
.nrl-kit-views { display: flex; border-radius: 10px; overflow: hidden; }
.nrl-kit-view { display: flex; flex-direction: column; align-items: center; }
.nrl-kit-chibi { display: block; width: 80px; height: clamp(114px, 35vh, 134px); object-fit: cover; image-rendering: pixelated; background: linear-gradient(#407950 86%, #326541 86%); }
.nrl-kit-view-label { margin-top: 4px; }
.nrl-kit-art-trial .nrl-kit-portrait { width: 76px; image-rendering: pixelated; }
.nrl-kit-card .nrl-kit-portrait { margin-block: auto; }
.nrl-kit-art-trial .nrl-kit-facing { display: none; }
@media (max-width: 740px) {
  .nrl-kit-art-trial .nrl-kit-body { gap: 10px; }
  .nrl-kit-chibi { height: clamp(98px, 33vh, 134px); }
  .nrl-kit-art-trial .nrl-kit-portrait { width: 58px; }
  .nrl-kit-art-trial .nrl-kit-facing { display: flex; }
  .nrl-kit-facing .nrl-btn { flex: 1; min-height: 44px; }
  .nrl-kit-preview[data-facing="front"] [data-kit-view="back"],
  .nrl-kit-preview[data-facing="back"] [data-kit-view="front"],
  .nrl-kit-view-label { display: none; }
}
@media (max-width: 540px) {
  .nrl-kit-art-trial .nrl-kit-body { flex-direction: column; }
  .nrl-kit-art-trial .nrl-kit-head { padding-inline-end: 44px; }
  .nrl-kit-art-trial .nrl-kit-controls { flex: 1 1 auto; }
}
@media (max-height: 430px) {
  .nrl-kit-art-trial .nrl-kit-head { min-height: 36px; margin-bottom: 4px; }
  .nrl-kit-art-trial .nrl-kit-side { gap: 6px; min-height: 0; }
  .nrl-kit-chibi { height: clamp(82px, 26vh, 108px); }
}
@media (max-width: 740px) and (max-height: 430px) {
  .nrl-kit-chibi { height: clamp(68px, 20vh, 84px); }
  .nrl-kit-art-trial .nrl-kit-portrait { width: 48px; }
}
@media (max-height: 340px) {
  .nrl-kit-art-trial .nrl-kit-preview { padding: 0; }
  .nrl-kit-art-trial .nrl-kit-preview figure { padding-block: 2px; }
  .nrl-kit-art-trial .nrl-kit-head { min-height: 36px; }
  .nrl-kit-chibi { width: 64px; height: clamp(64px, 22vh, 80px); }
  .nrl-kit-art-trial .nrl-kit-portrait { width: 46px; }
}
/* ── Guide, under Office (N7, #188, #344) ─────────────────────────────────── */
/* SuperCOOKED Phase 6: a screen header (title, topic count, Replay at the right), then the topics as News-style rows
   beside the page. #206: only the topics and the page scroll; the header stays in view. */
.nrl-guide { font-size: 0.8125rem; display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
.nrl-guide-tabs, .nrl-guide-foot { flex: 0 0 auto; }
/* Replay (and the build label) wrap under the title rather than scroll out of the header at a big text size. */
.nrl-guide .nrl-screen-head { flex-wrap: wrap; row-gap: 4px; }
.nrl-guide .nrl-screen-tools { overflow: visible; flex-wrap: wrap; justify-content: flex-end; }
.nrl-guide-split { flex: 1 1 auto; min-height: 0; display: flex; gap: 12px; }
.nrl-guide-rail { flex: 0 0 min(34%, 15rem); min-width: 0; overflow-y: auto; overscroll-behavior: contain; }
.nrl-guide-tabs { display: flex; flex-direction: column; gap: 6px; }
.nrl-guide-body { flex: 1 1 auto; min-width: 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding-right: 4px; }
.nrl-guide-tabs > .nrl-btn.nrl-guide-tab {
  display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 1px; width: 100%; min-height: 44px; padding: 6px 12px;
  box-sizing: border-box; border-radius: 12px; text-align: left; text-transform: none; letter-spacing: normal;
  background: var(--nrl-panel); box-shadow: inset 0 0 0 1px var(--nrl-line); color: var(--nrl-text);
}
.nrl-guide-tabs > .nrl-btn.nrl-guide-tab { position: relative; padding-right: 30px; }
.nrl-guide-tab::after { content: '▸'; position: absolute; right: 12px; top: 50%; transform: translateY(-50%); color: var(--nrl-muted); }
.nrl-guide-tabs > .nrl-btn.nrl-guide-tab[aria-pressed="true"] { background: var(--nrl-raised); box-shadow: inset 0 0 0 1px var(--nrl-accent); }
.nrl-guide-tab-name { font-family: var(--nrl-f-label); font-size: 1rem; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; line-height: 1.15; }
.nrl-guide-tab-title { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.75rem; font-weight: 400; color: var(--nrl-text-2); }
.nrl-btn.nrl-guide-back { display: none; align-self: flex-start; margin: 0 0 4px; }
/* A narrow window (a phone upright, a small desktop pane) shows the topics, or the page once one is picked, with ◂ Topics back. */
@media (max-width: 560px) {
  .nrl-guide-rail { flex: 1 1 auto; }
  .nrl-guide[data-view="page"] .nrl-guide-rail, .nrl-guide[data-view="list"] .nrl-guide-body { display: none; }
  .nrl-btn.nrl-guide-back { display: inline-flex; align-items: center; justify-content: center; }
}
.nrl-guide h2 { margin: 0; }
.nrl-guide h3 { margin: 12px 0 4px; }
/* N14 (#263): the screen a page describes, one tap away. */
.nrl-guide-head { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 12px; margin: 0 0 6px; }
.nrl-btn.nrl-guide-link { min-height: 36px; padding: 0 12px; font-size: 0.875rem; border-radius: 8px; }
/* A section's link (the coach calls' Open Coach calls), under its text in the scroll: a full 44px tap. */
.nrl-guide-page > .nrl-btn.nrl-guide-link { min-height: 44px; margin: 2px 0 6px; }
.nrl-guide p { margin: 4px 0; line-height: 1.5; color: var(--nrl-text-2); overflow-wrap: anywhere; }
.nrl-guide ul { margin: 4px 0 4px 18px; padding: 0; color: var(--nrl-text-2); }
.nrl-guide li { margin: 3px 0; line-height: 1.45; overflow-wrap: anywhere; }
.nrl-guide b, .nrl-guide strong { color: var(--nrl-text); }
.nrl-guide-figure { border-radius: 10px; overflow: hidden; background: var(--nrl-panel); padding: 6px; }
.nrl-guide-foot { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.nrl-guide-build { font-family: var(--nrl-f-num); font-size: 0.6875rem; color: var(--nrl-muted); white-space: nowrap; }
/* Up to 900px the build label's room goes to the header's title and topic count. */
@media (max-width: 900px) { .nrl-guide-build { display: none; } }
`;
