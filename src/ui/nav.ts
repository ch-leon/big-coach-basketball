// src/ui/nav.ts — the dock's tabs + screen registry. See BAK-163, #344,
// docs/specs/club-dock.md (#1377) and docs/specs/ui-broadcast-quiet.md (the dock, 3i Club).
// nav.ts imports NO screen modules: screens register themselves from main.ts
// via registerScreen(). No Phaser imports.
//
// SQUAD · TRAINING · MATCHDAY · SEASON · CLUB. There is no home tab: the grounds
// are home. Each tab opens its screen as a sheet above the dock, and tapping the
// open tab again closes it (so does Escape). CLUB is a pop-up sheet of tiles over
// the dimmed grounds (internal id 'office'; 'club' is the grounds), each with a
// status line (yellow when it wants attention). Guide, Settings and Save & quit
// sit in the ⚙ menu, top right, and the ✉ inbox (News, #1378) beside it. The open screen's tab carries aria-current="page"
// (its screen key, see openScreen in dom.ts); a screen from a tile marks CLUB and
// its own tile. The mark is a fill and a bar under the label, so it reads without
// its colour (#344).

import { setOfficeBack } from './back';
import { activateMenu } from './anchoredMenu';
import { bus } from '../core/events';
import {
  button,
  el,
  dock,
  mount,
  ensureStyles,
  activeScreen,
  closeScreen,
  closeModal,
  screenKey,
  setScreenKey,
  onScreenChange,
  onDialogChange,
  sheetLeaving,
  dialogOpen,
  trackChromeInset,
} from './dom';

/** A tile's status line in Office: "+$3,240 / week", "3 unread" (attn: yellow). */
export interface NavStatus {
  text: string;
  attn?: boolean;
}

/** Where a destination sits and which other screen keys light it up. */
export interface NavPlacement {
  /** A tile in CLUB's sheet rather than a tab of its own. */
  more?: boolean;
  badgeLabel?: (count: number) => string;
  /** A visible point total, alongside any contract warning dot. */
  showPoints?: boolean;
  /** Office only: a visible tile explains why it has not opened yet. */
  locked?: () => string | null;
  /** Other screen keys this entry stands for (League holds the ladder, Squad the lineup). */
  holds?: string[];
  /** Office tiles: the line under the name, read each time the sheet opens. */
  status?: () => NavStatus | null;
  /** No tab or tile: reached from a tab's segments (Recruit, Game plan, Fixtures…), a link, and by open(). */
  hidden?: boolean;
  /** An item in the ⚙ menu, top right (Guide, Settings, Save & quit): no tab, no tile, lights nothing. */
  gear?: boolean;
  /**
   * The ✉ button beside ⚙ (News, #1378): no tab, no tile. Its count (setBadge) is the decisions
   * waiting, shown as the red pill "✉ 1 TO ANSWER"; unread news alone shows nothing.
   */
  inbox?: boolean;
  /** Office tiles: shown only while this holds, read each time the sheet opens (Supporters, club loop careers only, #987). */
  shown?: () => boolean;
}

/** A registered nav destination. */
export interface NavScreen {
  id: string;
  label: string;
  open: () => void;
  more: boolean;
  holds: string[];
  hidden: boolean;
  gear: boolean;
  inbox: boolean;
  badgeLabel?: NavPlacement['badgeLabel'];
  showPoints?: boolean;
  status?: () => NavStatus | null;
  locked?: () => string | null;
  shown?: () => boolean;
}

/** Handle to the mounted tabs. */
export interface Nav {
  el: HTMLElement;
  registerScreen(id: string, label: string, open: () => void, placement?: NavPlacement): void;
  /** An alert count on a registered screen: a dot on its tab (or on OFFICE); 0 clears it. */
  setBadge(id: string, count: number): void;
  /**
   * A red dot, no number, on a registered screen's tab (#369), read out as
   * `label`; off hides it. Unlike a count it never rolls up into OFFICE.
   */
  setDot(id: string, on: boolean, label?: string): void;
  /**
   * Open directly, bypassing tile locks (the HUD, tutorial and warning links). Every
   * registered key, plus OFFICE_ID (CLUB's tiles) and HOME_ID (back to the grounds).
   */
  open(id: string): void;
  destroy(): void;
  /** Monotonic count of screen navigation changes. */
  generation(): number;
}

/** What the dock tells its owner. */
export interface NavOptions {
  /** Career controls above the dock on the grounds, Squad and Lineup. */
  tray?: { el: HTMLElement; refresh(): void; destroy(): void } | undefined;
  /**
   * A dock tab tapped and its view now up (#450's tab views): a tab's screen or CLUB's
   * sheet, by id (a tab's screen id, OFFICE_ID). Not a tap that closes it, not a tile,
   * and not open() from elsewhere. Going back to the grounds sends nothing (#1377).
   */
  onTabView?: (id: string) => void;
}

/** The label CLUB's tab reads (internal id 'office'): "CLUB ▴" while its sheet is up. */
export const OFFICE_LABEL = 'Club';

/** The most tiles that fit in three rows of four; one more is a fourth row. */
export const OFFICE_THREE_ROWS = 12;

/**
 * Pure, DOM-free screen registry with id-keyed replace semantics. Extracted so
 * registration/replacement logic is unit-testable without the DOM. Registering
 * an existing id replaces that entry in place (preserving order); a new id is
 * appended. The registry preserves insertion order for rendering.
 */
/** An Office tile shows unless its `shown` says no, or throws (no game loaded yet). */
export function navTileShown(s: { shown?: () => boolean }): boolean {
  try {
    return s.shown?.() ?? true;
  } catch {
    return false;
  }
}

export class ScreenRegistry {
  private order: string[] = [];
  private map = new Map<string, NavScreen>();

  /** Add or replace a screen by id. Returns true if this replaced an existing id. */
  set(id: string, label: string, open: () => void, placement: NavPlacement = {}): boolean {
    const existed = this.map.has(id);
    const gear = placement.gear === true;
    const inbox = placement.inbox === true;
    this.map.set(id, {
      id, label, open, more: placement.more === true, holds: placement.holds ?? [], hidden: placement.hidden === true || gear || inbox, gear, inbox,
      ...(placement.showPoints ? { showPoints: true } : {}),
      ...(placement.badgeLabel ? { badgeLabel: placement.badgeLabel } : {}),
      ...(placement.status ? { status: placement.status } : {}),
      ...(placement.locked ? { locked: placement.locked } : {}),
      ...(placement.shown ? { shown: placement.shown } : {}),
    });
    if (!existed) this.order.push(id);
    return existed;
  }

  get(id: string): NavScreen | undefined {
    return this.map.get(id);
  }

  has(id: string): boolean {
    return this.map.has(id);
  }

  /** Screens in insertion order. */
  list(): NavScreen[] {
    return this.order.map((id) => this.map.get(id)!);
  }

  get size(): number {
    return this.map.size;
  }

  /** The id of the entry a screen key lights up (its own id, or the entry that holds it). */
  owner(key: string | null): string | null {
    if (!key) return null;
    const holder = this.list().find((s) => !s.hidden && s.holds.includes(key))?.id ?? null;
    if (this.map.has(key) && !this.map.get(key)!.hidden) return key;
    return holder;
  }

  /** Whether `key` belongs to a screen in CLUB's sheet. */
  inMore(key: string | null): boolean {
    const id = this.owner(key);
    return id !== null && this.map.get(id)!.more;
  }
}

/** What a nav button's marks show (#369): the count's text, whether a dot shows, and what it reads out. */
export interface BadgeView {
  count: string | null;
  dot: boolean;
  ariaLabel: string | null;
}

/** A button's count and dot, as read out. Pure. (The dock shows a count as a dot too.) */
export function badgeView(label: string, count: number, dot: string | null = null): BadgeView {
  const unread = count > 0 ? `${label}, ${count} unread` : null;
  return {
    count: count > 0 ? (count > 99 ? '99+' : String(count)) : null,
    dot: dot !== null,
    ariaLabel: unread && dot ? `${unread}; ${dot}` : unread ?? dot,
  };
}

/**
 * The ✉ button (#1378, club-dock.md): a plain ✉, or while `waiting` decisions are pending the red
 * pill "✉ 1 TO ANSWER". What it reads out names the count. Pure.
 */
export function inboxView(waiting: number): { text: string; label: string; pending: boolean } {
  if (waiting <= 0) return { text: '✉', label: 'Inbox', pending: false };
  return { text: `✉ ${waiting} TO ANSWER`, label: `Inbox, ${waiting === 1 ? '1 decision' : `${waiting} decisions`} to answer`, pending: true };
}

/** CLUB's count: its tiles' counts. Dots stay on their own tabs (#369). Pure. */
export function moreBadgeCount(screens: readonly NavScreen[], counts: ReadonlyMap<string, number>): number {
  let total = 0;
  for (const s of screens) if (s.more) total += counts.get(s.id) ?? 0;
  return total;
}

/**
 * The grounds (home, no button: nav.open(HOME_ID) closes whatever is up) and CLUB's
 * tile sheet, the dock's one fixed button, by its data-screen. CLUB keeps the id
 * 'office' because 'club' is the grounds (club-dock.md rule 4).
 */
export const HOME_ID = 'club';
export const OFFICE_ID = 'office';

/**
 * The dock's four screen tabs (CLUB, the fifth, is the tile sheet), by their first segment's
 * key, and the keys each holds: its other segments and the screens behind its links
 * (club-dock.md rule 4). main.ts registers them; the dock lights the tab for any of them.
 */
export const TAB_HOLDS: Readonly<Record<'squad' | 'training' | 'lineup' | 'events', readonly string[]>> = {
  squad: ['recruit'],
  training: ['drills', 'kitbag'],
  lineup: ['plan', 'plays', 'calls', 'playbook'],
  events: ['missions', 'fixtures', 'ladder', 'history'],
};

/** The tabs the Card Week tray shows with (nav.ts:mark): the grounds, Squad (and Recruit) and Lineup. */
export function trayShows(registry: ScreenRegistry, key: string | null, screenUp: boolean): boolean {
  return !screenUp || registry.owner(key) === 'squad' || key === 'lineup';
}

/** What the dock marks for a screen key (#344). Pure. */
export interface NavMarks {
  /** Ids with aria-current="page", the fill and the bar: the open screen's tab, or CLUB and its tile. */
  current: string[];
  /** Ids whose label shows ▴: the open tab, CLUB while its sheet is up or holds the screen. */
  open: string[];
}

/**
 * The marks for screen `key`, with CLUB's sheet up or not. A screen from a tile
 * marks CLUB and its tile. Nothing over the grounds marks nothing (#1377: no home tab).
 */
export function navMarks(registry: ScreenRegistry, key: string | null, sheetUp: boolean): NavMarks {
  const owner = registry.owner(key);
  const inMore = registry.inMore(key);
  const current: string[] = [];
  const open: string[] = [];
  if (owner !== null) current.push(owner);
  if (owner !== null && !inMore && !sheetUp) open.push(owner);
  if (inMore) current.push(OFFICE_ID);
  if (inMore || sheetUp) open.push(OFFICE_ID);
  return { current, open };
}

/**
 * What a tab or tile reads out (#344): its name (not the caps or ▴), then its alerts (#369).
 * aria-current="page" says it is open, so the name doesn't. Pure.
 */
export function navSpeech(label: string, badge: BadgeView): string {
  return badge.ariaLabel ?? label;
}

/** A tab's text: the label in caps, "▴" after it while it is open. */
export function tabText(label: string, open: boolean): string {
  return `${label.toUpperCase()}${open ? ' ▴' : ''}`;
}

/**
 * Fill the dock's tab row and return a handle. registerScreen(id,label,open)
 * adds a tab that calls open() on a tap, (placement.more) a tile in CLUB, or
 * (placement.gear) an item in the ⚙ menu; re-registering the same id replaces
 * it in place (idempotent).
 */
export function createNav(opts: NavOptions = {}, register?: (nav: Nav) => void): Nav {
  ensureStyles();
  const parts = dock();
  const root = parts.tabs;
  const tray = opts.tray;
  let stopTrackingTray: (() => void) | undefined;
  if (tray) {
    parts.wrap.prepend(tray.el);
    // On the rail the tray leaves the dock for the foot of the screen; a sheet stands on it (#1633).
    stopTrackingTray = trackChromeInset(tray.el, '--nrl-tray-h', { defer: true });
  }

  const registry = new ScreenRegistry();
  const buttons = new Map<string, HTMLButtonElement>();
  const counts = new Map<string, number>();
  // A dot's read-out label by screen id (#369); absent means no dot.
  const dots = new Map<string, string>();
  let generation = 0;

  const sheet = el('div', { class: 'nrl-nav-sheet', attrs: { id: 'nrl-nav-sheet', role: 'menu', 'aria-label': OFFICE_LABEL } });
  sheet.hidden = true;
  const sheetHead = el('div', { class: 'nrl-office-head', attrs: { 'aria-hidden': 'true' } },
    el('span', { class: 'nrl-office-title', text: OFFICE_LABEL }),
    el('span', { class: 'nrl-office-note', text: 'The grounds, the money and the people' }));
  const dim = el('div', { class: 'nrl-office-dim', attrs: { 'aria-hidden': 'true' } });
  dim.hidden = true;
  dim.addEventListener('click', () => setSheet(false));

  /** CLUB's tiles over the grounds: one sheet at a time, so an open screen closes first. */
  function openTiles(): void {
    generation++; // the tiles can come up without changing the screen slot
    closeModal(); // a dialog left open (a decision) would sit over the tiles
    closeScreen();
    setSheet(true);
  }
  const more = tabButton(OFFICE_LABEL, () => {
    if (!sheet.hidden) {
      generation++;
      setSheet(false);
      return;
    }
    openTiles();
    opts.onTabView?.(OFFICE_ID);
  });
  more.setAttribute('data-nav-more', '');
  more.setAttribute('data-screen', OFFICE_ID);
  more.setAttribute('aria-haspopup', 'menu');
  more.setAttribute('aria-controls', sheet.id);
  more.setAttribute('aria-expanded', 'false');

  // ⚙, top right: Guide, Settings and Save & quit (#1377). Shown once an item is registered.
  const gearMenu = el('div', { class: 'nrl-gear-menu', attrs: { id: 'nrl-gear-menu', role: 'menu', 'aria-label': 'Game menu' } });
  gearMenu.hidden = true;
  const gearBtn = button('⚙', () => setGear(gearMenu.hidden, true), { class: 'nrl-gear-btn' });
  gearBtn.setAttribute('data-nav-gear', '');
  gearBtn.setAttribute('aria-label', 'Game menu');
  gearBtn.setAttribute('aria-haspopup', 'menu');
  gearBtn.setAttribute('aria-controls', gearMenu.id);
  gearBtn.setAttribute('aria-expanded', 'false');
  // ✉, left of ⚙ (#1378): the inbox, News with the decisions on top. Shown once registered.
  let inboxId: string | null = null;
  const inboxBtn = button('✉', () => {
    if (!inboxId) return;
    setGear(false);
    // The open inbox closes on a second tap, as an open tab does.
    if (screenKey() === inboxId && activeScreen()) { closeScreen(); return; }
    pick(inboxId, false);
  }, { class: 'nrl-inbox-btn' });
  inboxBtn.setAttribute('data-nav-inbox', '');
  inboxBtn.hidden = true;
  // Its drawn width, for the resource strip's room (dom.ts): the pill is wider at large text.
  // Only on a change, and from the observer a frame later: writing a root property inside the
  // callback re-lays out the strip (and its own observer) in the same frame, which WebKit
  // reports as a ResizeObserver loop.
  let inboxWidth = '';
  let inboxFrame: number | null = null;
  const publishInboxWidth = (width?: number): void => {
    if (typeof document === 'undefined') return;
    const w = `${inboxBtn.hidden ? 0 : Math.round(width ?? (inboxBtn.offsetWidth || 0)) + 8}px`;
    if (w === inboxWidth) return;
    inboxWidth = w;
    document.documentElement.style.setProperty('--nrl-inbox-w', w);
  };
  const inboxSize = typeof ResizeObserver === 'undefined' ? null
    : new ResizeObserver(([entry]) => {
      if (!entry) return;
      const width = entry.borderBoxSize?.[0]?.inlineSize;
      if (inboxFrame !== null) cancelAnimationFrame(inboxFrame);
      inboxFrame = requestAnimationFrame(() => {
        inboxFrame = null;
        publishInboxWidth(width);
      });
    });
  inboxSize?.observe(inboxBtn, { box: 'border-box' });
  const gearBox = el('div', { class: 'nrl-gear' }, inboxBtn, gearBtn, gearMenu);
  gearBox.hidden = true;
  const gearItems = new Map<string, HTMLButtonElement>();
  let releaseGearMenu: (() => void) | null = null;

  function paintInbox(): void {
    const v = inboxView(inboxId ? counts.get(inboxId) ?? 0 : 0);
    if (inboxBtn.textContent !== v.text) inboxBtn.textContent = v.text;
    inboxBtn.toggleAttribute('data-inbox-pending', v.pending);
    inboxBtn.setAttribute('aria-label', v.label);
    inboxBtn.title = v.label;
    // CSS reserves the plain inbox's space until the observer reports its width.
    if (!inboxSize) publishInboxWidth();
  }

  function setGear(open: boolean, restoreFocus = false): void {
    if (open === !gearMenu.hidden) return;
    gearMenu.hidden = !open;
    gearBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      document.addEventListener('pointerdown', outsideGear, true);
      releaseGearMenu = activateMenu(gearMenu, (restore) => setGear(false, restore));
    } else {
      document.removeEventListener('pointerdown', outsideGear, true);
      releaseGearMenu?.();
      releaseGearMenu = null;
      if (restoreFocus && gearBtn.isConnected) gearBtn.focus();
    }
  }
  function outsideGear(e: Event): void {
    if (!gearBox.contains(e.target as Node)) setGear(false);
  }

  function tabButton(label: string, onTap: () => void): HTMLButtonElement {
    const b = button('', onTap);
    b.append(el('span', { class: 'nrl-nav-label', text: tabText(label, false) }));
    // ▴'s room, on every tab (#607): hidden, and as wide as the ▴ an open tab's label
    // gains, which takes its place (dom.ts). So opening a tab doesn't move the tabs after it.
    const room = tabText(label, true).slice(tabText(label, false).length);
    if (room) b.append(el('span', { class: 'nrl-nav-room', text: room }));
    b.setAttribute('data-label', label);
    return b;
  }

  function setLabel(b: HTMLButtonElement, open: boolean): void {
    const label = b.getAttribute('data-label') ?? '';
    const text = tabText(label, open);
    const span = b.querySelector('.nrl-nav-label');
    if (!span || span.textContent === text) return;
    // ▴ in a span of its own, so a narrow dock can drop it (#344: the bar marks the open tab).
    const name = label.toUpperCase();
    span.replaceChildren(name, ...(text === name ? [] : [el('span', { class: 'nrl-nav-caret', text: text.slice(name.length) })]));
  }

  function setSheet(open: boolean): void {
    if (!open && sheet.hidden) return;
    if (open) paintTiles();
    // A tile's sheet takes the tiles' place, with no entrance (#605).
    else sheetLeaving();
    sheet.hidden = !open;
    setOfficeBack(open ? () => setSheet(false) : null);
    dim.hidden = !open;
    more.setAttribute('aria-expanded', String(open));
    mark(screenKey());
    if (!open && !activeScreen()) tray?.refresh();
  }

  function pick(id: string, toggle = true): void {
    setGear(false);
    if (id === OFFICE_ID) return openTiles();
    setSheet(false);
    // The grounds: whatever is up comes down.
    if (id === HOME_ID && !registry.has(id)) {
      generation++;
      closeScreen();
      tray?.refresh();
      return;
    }
    const owner = registry.owner(screenKey());
    // A tab tapped while its own sheet is open closes it (#344: the dock is a toggle).
    if (toggle && owner === id && !registry.get(id)?.more && activeScreen()) {
      closeScreen();
      return;
    }
    registry.get(id)?.open();
    // A screen opened without a key still lights its own tab.
    if (activeScreen() && screenKey() === null) setScreenKey(id);
  }

  // Mount the complete dock once during startup. Individual registrations
  // after setup still update it immediately, including replacements.
  let registering = false;
  function layout(): void {
    if (registering) return;
    const tabs = registry.list().filter((s) => !s.more && !s.hidden);
    const sheeted = registry.list().filter((s) => s.more && !s.hidden);
    root.replaceChildren(...tabs.map((s) => buttons.get(s.id)!));
    // SuperCOOKED 50: "CLUB" over the tiles, and what it holds.
    sheet.replaceChildren(sheetHead, ...sheeted.map((s) => buttons.get(s.id)!));
    if (sheeted.length > 0) {
      more.setAttribute('data-nav-holds', sheeted.flatMap((s) => [s.id, ...s.holds]).join(' '));
      root.append(more);
    }
    setGear(false, gearItems.size > 0);
    gearMenu.replaceChildren(...registry.list().filter((s) => s.gear).map((s) => gearItems.get(s.id)!));
    gearBtn.hidden = gearItems.size === 0;
    inboxBtn.hidden = inboxId === null;
    gearBox.hidden = gearItems.size === 0 && inboxId === null;
    paintInbox();
    mark(screenKey());
    paintMoreBadge();
  }

  function mark(key: string | null): void {
    const m = navMarks(registry, key, !sheet.hidden);
    if (tray) tray.el.hidden = !sheet.hidden || !trayShows(registry, key, activeScreen() !== null);
    if (key !== null && key === inboxId) inboxBtn.setAttribute('aria-current', 'page');
    else inboxBtn.removeAttribute('aria-current');
    const all: [string, HTMLButtonElement][] = [...buttons, [OFFICE_ID, more]];
    for (const [id, btn] of all) {
      if (m.current.includes(id)) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
      if (!registry.get(id)?.more) setLabel(btn, m.open.includes(id));
    }
  }

  function registerScreen(id: string, label: string, open: () => void, placement: NavPlacement = {}): void {
    registry.set(id, label, open, placement);
    if (inboxId === id && !placement.inbox) inboxId = null;
    if (placement.inbox) {
      inboxId = id;
      gearItems.delete(id);
      buttons.delete(id);
      layout();
      return;
    }
    if (placement.gear) {
      const item = button(label, () => {
        setGear(false, true);
        pick(id, false);
      }, { class: 'nrl-gear-item' });
      item.setAttribute('role', 'menuitem');
      item.setAttribute('data-screen', id);
      gearItems.set(id, item);
      buttons.delete(id);
      layout();
      return;
    }
    gearItems.delete(id);
    if (placement.hidden) {
      buttons.delete(id);
      layout();
      return;
    }
    let btn: HTMLButtonElement;
    if (placement.more) {
      btn = button('', () => {
        const reason = registry.get(id)?.locked?.();
        if (reason) {
          bus.emit('ui:notify', { text: reason, kind: 'info' });
          return;
        }
        pick(id);
      });
      btn.append(el('span', { class: 'nrl-office-name', text: label }), el('span', { class: 'nrl-office-status' }));
      btn.setAttribute('role', 'menuitem');
    } else {
      btn = tabButton(label, () => {
        pick(id);
        if (registry.owner(screenKey()) === id) opts.onTabView?.(id);
      });
    }
    btn.setAttribute('data-screen', id);
    if (placement.holds?.length) btn.setAttribute('data-nav-holds', placement.holds.join(' '));
    buttons.set(id, btn);
    paintBadge(id);
    layout();
  }

  /** CLUB's status lines, read when the sheet opens. */
  function paintTiles(): void {
    for (const s of registry.list()) {
      if (!s.more) continue;
      const line = buttons.get(s.id)?.querySelector<HTMLElement>('.nrl-office-status');
      if (!line) continue;
      let st: NavStatus | null = null;
      try {
        st = s.status?.() ?? null;
      } catch {
        st = null; // no game loaded yet
      }
      const reason = s.locked?.() ?? null;
      const btn = buttons.get(s.id)!;
      btn.hidden = !navTileShown(s);
      btn.classList.toggle('nrl-office-locked', reason !== null);
      if (reason) btn.setAttribute('aria-disabled', 'true');
      else btn.removeAttribute('aria-disabled');
      line.textContent = reason ?? st?.text ?? '';
      line.toggleAttribute('data-attn', !reason && st?.attn === true);
    }
    // More than twelve tiles is a fourth row: the tiles sit closer on a phone on its side.
    const showing = registry.list().filter((s) => s.more && !s.hidden && navTileShown(s)).length;
    sheet.classList.toggle('nrl-nav-sheet-four', showing > OFFICE_THREE_ROWS);
  }

  function paintBadge(id: string): void {
    const btn = buttons.get(id);
    const sc = registry.get(id);
    if (!btn || !sc) return;
    const count = counts.get(id) ?? 0;
    const v = badgeView(sc.label, count, dots.get(id) ?? null);
    const dot = dots.get(id);
    if (count && sc.badgeLabel) v.ariaLabel = [`${sc.label}, ${sc.badgeLabel(count)}`, dot].filter(Boolean).join('; ');
    if (sc.showPoints) {
      let points = btn.querySelector<HTMLElement>('[data-squad-points]');
      if (count) {
        if (!points) {
          points = el('span', { class: 'nrl-squad-points', attrs: { 'data-squad-points': '', 'aria-hidden': 'true' } });
          btn.append(points);
        }
        points.textContent = String(count);
      } else points?.remove();
    }
    paint(btn, sc.showPoints ? { ...v, count: null } : v, !sc.more);
    // A tile with nothing to add reads its name and status line as they show.
    if (sc.more && v.ariaLabel === null) btn.removeAttribute('aria-label');
    else say(btn, sc.label, v);
  }

  function paintMoreBadge(): void {
    const v = badgeView(OFFICE_LABEL, moreBadgeCount(registry.list(), counts));
    paint(more, v, true);
    say(more, OFFICE_LABEL, v);
  }

  /** A button's spoken label: its name (not the caps or ▴), then its alerts (#344). */
  function say(btn: HTMLButtonElement, label: string, v: BadgeView): void {
    const text = navSpeech(label, v);
    if (btn.getAttribute('aria-label') !== text) btn.setAttribute('aria-label', text);
  }

  function setBadge(id: string, count: number): void {
    // Repeated state publications can leave the inbox button as it is.
    if (id === inboxId && counts.get(id) === count) return;
    counts.set(id, count);
    if (id === inboxId) { paintInbox(); return; }
    paintBadge(id);
    if (registry.get(id)?.more) {
      paintMoreBadge();
      if (!sheet.hidden) paintTiles();
    }
  }
  function setDot(id: string, on: boolean, label?: string): void {
    const next = on ? label ?? registry.get(id)?.label ?? id : null;
    if ((dots.get(id) ?? null) === next) return;
    if (next === null) dots.delete(id);
    else dots.set(id, next);
    paintBadge(id);
  }


  // Over the grounds and any sheet, under the dock (the dock stays bright and tappable).
  mount(dim);
  mount(sheet);
  mount(gearBox);
  const offScreen = onScreenChange((key) => {
    setGear(false);
    generation++;
    if (sheet.hidden) mark(key);
    else setSheet(false);
    // Back on the grounds: the Card Week tray reads the state again, as the CLUB home tab's tap did (#1377).
    if (key === null && !activeScreen()) tray?.refresh();
  });
  // Playing or resuming a match and advancing through a bye need not open
  // a screen or dialog. Both supersede any load started on the old Grounds.
  const moved = () => { generation++; };
  const offDialog = onDialogChange(moved);
  const offKickoff = bus.on('match:started', () => {
    moved();
    setGear(false);
    if (!sheet.hidden) setSheet(false);
  });
  const offWeek = bus.on('week:advanced', moved);
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || e.altKey || e.ctrlKey || e.metaKey) return;
    if (!sheet.hidden) setSheet(false);
    else if (activeScreen() && !dialogOpen() && !document.querySelector('.nrl-modal-backdrop:not(.nrl-screen-backdrop)')) closeScreen();
  };
  document.addEventListener('keydown', onKey);
  mark(screenKey());

  const nav: Nav = {
    el: root,
    registerScreen,
    setBadge,
    setDot,
    open: (id) => pick(id, false),
    generation: () => generation,
    destroy() {
      setOfficeBack(null);
      offScreen();
      offDialog();
      offKickoff();
      offWeek();
      stopTrackingTray?.();
      tray?.destroy();
      inboxSize?.disconnect();
      if (inboxFrame !== null) cancelAnimationFrame(inboxFrame);
      document.documentElement.style.setProperty('--nrl-inbox-w', '');
      setGear(false);
      document.removeEventListener('keydown', onKey);
      root.replaceChildren();
      sheet.remove();
      dim.remove();
      gearBox.remove();
    },
  };
  if (register) {
    registering = true;
    register(nav);
    registering = false;
    layout();
  }
  return nav;
}

/** The alert on a tab (an 8px dot, for a count or a #369 dot); a tile shows no dot. What it reads out is say()'s. */
function paint(btn: HTMLButtonElement, v: BadgeView, dotted: boolean): void {
  let badge = btn.querySelector<HTMLElement>('.nrl-nav-dot');
  const on = dotted && (v.count !== null || v.dot);
  if (!on) badge?.remove();
  else {
    if (!badge) {
      badge = el('span', { class: 'nrl-nav-dot', attrs: { 'aria-hidden': 'true', 'data-nav-badge': '' } });
      btn.appendChild(badge);
    }
    if (v.count !== null) badge.setAttribute('data-count', v.count);
    else badge.removeAttribute('data-count');
  }
}
