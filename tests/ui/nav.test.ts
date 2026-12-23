import { describe, it, expect } from 'vitest';
import { ScreenRegistry, tabText } from '../../src/ui/nav';
import { closeTopMost } from '../../src/ui/back';

// DOM tests (createNav / button rendering) are skipped: jsdom is not installed
// and the vitest environment is 'node' (see vite.config.ts). The registry that
// backs createNav is extracted as a pure class so its id-keyed replace semantics
// are covered here without the DOM.
describe('ScreenRegistry (nav registry logic)', () => {
  it('registers a new screen and preserves insertion order', () => {
    const r = new ScreenRegistry();
    r.set('squad', 'Squad', () => {});
    r.set('recruit', 'Recruit', () => {});
    expect(r.size).toBe(2);
    expect(r.list().map((s) => s.id)).toEqual(['squad', 'recruit']);
    expect(r.has('squad')).toBe(true);
  });

  it('replaces an existing id in place (idempotent, no duplicates)', () => {
    const r = new ScreenRegistry();
    r.set('squad', 'Squad', () => {});
    r.set('recruit', 'Recruit', () => {});
    const replaced = r.set('squad', 'My Squad', () => {});
    expect(replaced).toBe(true);
    expect(r.size).toBe(2); // no duplicate added
    // Order is preserved (squad stays first, not moved to the end).
    expect(r.list().map((s) => s.id)).toEqual(['squad', 'recruit']);
    expect(r.get('squad')?.label).toBe('My Squad');
  });

  it('returns false when adding a brand-new id', () => {
    const r = new ScreenRegistry();
    expect(r.set('fixtures', 'Fixtures', () => {})).toBe(false);
  });

  it('stores the open callback and invokes the latest one after replace', () => {
    const r = new ScreenRegistry();
    let calls: string[] = [];
    r.set('build', 'Build', () => calls.push('v1'));
    r.set('build', 'Build', () => calls.push('v2'));
    r.get('build')?.open();
    expect(calls).toEqual(['v2']);
  });
});

describe('tabs and More (#344)', () => {
  const r = new ScreenRegistry();
  r.set('squad', 'Squad', () => {});
  r.set('fixtures', 'League', () => {}, { holds: ['ladder'] });
  r.set('staff', 'Staff', () => {}, { more: true });

  it('lights the tab a screen key belongs to', () => {
    expect(r.owner('squad')).toBe('squad');
    expect(r.owner('ladder')).toBe('fixtures');
    expect(r.owner('kit')).toBeNull();
    expect(r.owner(null)).toBeNull();
  });

  it('knows which screens live in the More sheet', () => {
    expect(r.inMore('staff')).toBe(true);
    expect(r.inMore('squad')).toBe(false);
    expect(r.inMore('ladder')).toBe(false);
    expect(r.list().filter((s) => !s.more).map((s) => s.id)).toEqual(['squad', 'fixtures']);
  });
});

import { CSS } from '../../src/ui/dom';

describe('the dock on landscape phones (Broadcast Quiet)', () => {
  it('is one 64px row: status, tabs, PLAY WEEK, with tab labels of 14px or more (rem since the text size, #371)', () => {
    expect(CSS).toMatch(/\.nrl-dock \{[^}]*height: 64px/);
    expect(CSS).toMatch(/\.nrl-dock-tabs > \.nrl-btn \{[^}]*height: 44px[^}]*font-size: 1rem/);
    const narrow = CSS.slice(CSS.indexOf('@media (max-width: 760px)'));
    expect(narrow).toMatch(/\.nrl-dock-tabs > \.nrl-btn \{[^}]*font-size: 0\.875rem/);
  });

  it('marks the open screen and clears the home bar', () => {
    expect(CSS).toMatch(/\.nrl-dock-tabs > \.nrl-btn\[aria-current="page"\]/);
    expect(CSS).toMatch(/\.nrl-dock-wrap \{[^}]*max\(12px, var\(--nrl-safe-b\)\)/);
  });

  it('shows the open tab with ▴', () => {
    expect(tabText('Squad', true)).toBe('SQUAD ▴');
    expect(tabText('Squad', false)).toBe('SQUAD');
    expect(tabText('Club', true)).toBe('CLUB ▴');
  });
});

describe('hidden entries (Lineup, Recruit: Squad segments)', () => {
  const r = new ScreenRegistry();
  r.set('squad', 'Squad', () => {}, { holds: ['lineup', 'recruit'] });
  r.set('lineup', 'Lineup', () => {}, { hidden: true });
  it('light the tab that holds them, not their own', () => {
    expect(r.owner('lineup')).toBe('squad');
    expect(r.owner('squad')).toBe('squad');
    expect(r.get('lineup')?.hidden).toBe(true);
  });
});

// #369: Squad's red dot when a contract ends within 4 weeks: no number, a label, never in More.
import { badgeView, inboxView, moreBadgeCount } from '../../src/ui/nav';

describe('the dot (#369)', () => {
  it('shows a dot with no number, read out by its label', () => {
    const v = badgeView('Squad', 0, 'Squad — 2 contracts end within 4 weeks');
    expect(v).toEqual({ count: null, dot: true, ariaLabel: 'Squad — 2 contracts end within 4 weeks' });
  });

  it('off, nothing shows and nothing is read out; a count still reads as before', () => {
    expect(badgeView('Squad', 0)).toEqual({ count: null, dot: false, ariaLabel: null });
    expect(badgeView('News', 3)).toEqual({ count: '3', dot: false, ariaLabel: 'News, 3 unread' });
    expect(badgeView('News', 120).count).toBe('99+');
    expect(badgeView('News', 2, 'a dot').ariaLabel).toBe('News, 2 unread; a dot');
  });

  it("doesn't add to More: only the sheet's counts do", () => {
    const r = new ScreenRegistry();
    r.set('squad', 'Squad', () => {});
    r.set('contracts', 'Contracts', () => {}, { more: true });
    r.set('finance', 'Finance', () => {}, { more: true });
    // Squad has a dot (and no count); the dot lives on its own button.
    expect(moreBadgeCount(r.list(), new Map())).toBe(0);
    expect(moreBadgeCount(r.list(), new Map([['squad', 4], ['finance', 2]]))).toBe(2);
  });
});

// #344: the open-tab marker (a fill and a bar, so it reads without colour) and what each button says.
import { navMarks, navSpeech, trayShows, HOME_ID, OFFICE_ID, TAB_HOLDS } from '../../src/ui/nav';
import { dockTab } from '../../src/analytics/events';

describe('the marker (#344)', () => {
  const r = new ScreenRegistry();
  r.set('squad', 'Squad', () => {}, { holds: ['recruit'] });
  r.set('events', 'Season', () => {}, { holds: ['ladder'] });
  r.set('recruit', 'Recruit', () => {}, { hidden: true });
  r.set('staff', 'Staff & Board', () => {}, { more: true });
  r.set('help', 'Guide', () => {}, { gear: true });

  it('marks nothing with nothing over the grounds: there is no home tab (#1377)', () => {
    expect(navMarks(r, null, false)).toEqual({ current: [], open: [] });
    expect(navMarks(r, HOME_ID, false)).toEqual({ current: [], open: [] });
  });

  it("marks an open tab with ▴, and the tab that holds a sheet's segment", () => {
    expect(navMarks(r, 'squad', false)).toEqual({ current: ['squad'], open: ['squad'] });
    expect(navMarks(r, 'recruit', false)).toEqual({ current: ['squad'], open: ['squad'] });
    expect(navMarks(r, 'ladder', false)).toEqual({ current: ['events'], open: ['events'] });
  });

  it('marks both CLUB and the tile for a screen opened from a tile', () => {
    expect(navMarks(r, 'staff', false)).toEqual({ current: ['staff', OFFICE_ID], open: [OFFICE_ID] });
  });

  it("while CLUB's sheet is up: CLUB shows ▴ and no tab is current", () => {
    expect(navMarks(r, null, true)).toEqual({ current: [], open: [OFFICE_ID] });
  });

  it('a screen with no tab (the kit) or from the ⚙ menu (the Guide) marks nothing', () => {
    expect(navMarks(r, 'kit', false)).toEqual({ current: [], open: [] });
    expect(navMarks(r, 'help', false)).toEqual({ current: [], open: [] });
    expect(r.get('help')).toMatchObject({ gear: true, hidden: true, more: false });
  });
});

// #1377 (club-dock.md rule 4): every key has one home, and the analytics name it the same way (rule 6).
describe('the five tabs and what they hold (#1377)', () => {
  const r = new ScreenRegistry();
  for (const [id, holds] of Object.entries(TAB_HOLDS)) r.set(id, id, () => {}, { holds: [...holds] });
  for (const key of Object.values(TAB_HOLDS).flat()) r.set(key, key, () => {}, { hidden: true });
  r.set('build', 'Build', () => {}, { more: true });

  it('registers SQUAD, TRAINING, MATCHDAY and SEASON under their first segments, in that order', () => {
    expect(r.list().filter((s) => !s.hidden && !s.more).map((s) => s.id)).toEqual(['squad', 'training', 'lineup', 'events']);
  });

  it('lights the tab for each of its segments and links', () => {
    const lit = (key: string): string | null => r.owner(key);
    expect(['recruit'].map(lit)).toEqual(['squad']);
    expect(['drills', 'kitbag'].map(lit)).toEqual(['training', 'training']);
    expect(['plan', 'plays', 'calls', 'playbook'].map(lit)).toEqual(['lineup', 'lineup', 'lineup', 'lineup']);
    expect(['missions', 'fixtures', 'ladder', 'history'].map(lit)).toEqual(['events', 'events', 'events', 'events']);
    expect(r.inMore('build')).toBe(true);
  });

  it('sends tab_viewed under the same tab the dock lights', () => {
    for (const [tab, holds] of Object.entries(TAB_HOLDS)) {
      for (const key of [tab, ...holds]) expect(dockTab(key), key).toBe(dockTab(r.owner(key)!));
    }
    expect(dockTab(OFFICE_ID)).toBe('club');
  });

  it('shows the Card Week tray on the grounds, Squad (and Recruit) and Lineup only', () => {
    expect(trayShows(r, null, false)).toBe(true);
    expect(['squad', 'recruit', 'lineup'].map((k) => trayShows(r, k, true))).toEqual([true, true, true]);
    expect(['plan', 'plays', 'training', 'events', 'build'].map((k) => trayShows(r, k, true))).toEqual([false, false, false, false, false]);
  });
});

describe('what a tab says (#344)', () => {
  it('its name, not the caps or ▴; aria-current says it is open, so the name never does', () => {
    expect(navSpeech('Squad', badgeView('Squad', 0))).toBe('Squad');
    expect(navSpeech('Club', badgeView('Club', 0))).toBe('Club');
    expect(navSpeech('Squad', badgeView('Squad', 0))).not.toMatch(/current|▴|SQUAD/);
  });

  it('then its alerts: a count, a dot (#369), both', () => {
    expect(navSpeech('Office', badgeView('Office', 2))).toBe('Office, 2 unread');
    const dot = 'Squad — 2 contracts end within 4 weeks';
    expect(navSpeech('Squad', badgeView('Squad', 0, dot))).toBe(dot);
    expect(navSpeech('News', badgeView('News', 1, 'a dot'))).toBe('News, 1 unread; a dot');
  });
});

describe('the dock at every text size (#344)', () => {
  const rule = (sel: string): string => {
    const i = CSS.indexOf(`${sel} {`);
    return i < 0 ? '' : CSS.slice(i, CSS.indexOf('}', i));
  };

  it("puts a 2px accent bar (the token, not a colour) under the open tab's label and an open tile's name (SuperCOOKED §4)", () => {
    const tab = rule('.nrl-dock-tabs > .nrl-btn[aria-current="page"] .nrl-nav-label::after, .nrl-dock-tabs > .nrl-btn[aria-expanded="true"] .nrl-nav-label::after');
    expect(tab).toMatch(/height: 2px/);
    expect(tab).toMatch(/background: var\(--nrl-accent\)/);
    const tile = rule('.nrl-nav-sheet > .nrl-btn[aria-current="page"] .nrl-office-name::after');
    expect(tile).toMatch(/height: 2px/);
    expect(tile).toMatch(/background: var\(--nrl-accent\)/);
  });

  it("gives way PLAY WEEK's sub-line first, never its label, and closes the tabs up at Large and Larger to 900px", () => {
    // 10000: the tabs' share of the shrink stays under a pixel until PLAY WEEK is down to its label.
    expect(rule('.nrl-dock-play')).toMatch(/flex: 0 10000 auto/);
    expect(rule('.nrl-dock-play')).not.toMatch(/min-width: 0/);
    expect(rule('.nrl-dock-advance-sub')).toMatch(/overflow: hidden;\s*white-space: normal;[^\n]*\n\s*overflow-wrap: anywhere/);
    expect(rule('.nrl-nav-label')).toMatch(/text-overflow: ellipsis/);
    const wide = CSS.slice(CSS.indexOf('@media (max-width: 900px)'));
    expect(wide).toMatch(/^@media \(max-width: 900px\) \{\s*html\[data-text-size\] \.nrl-dock-tabs > \.nrl-btn \{ padding: 0 5px/);
  });

  it('stacks into two rows in a narrow window, and to 620px at Large and Larger: money and PLAY WEEK over the five tabs', () => {
    expect(CSS).toMatch(/html\[data-text-size\] \.nrl-dock \{ height: auto; flex-wrap: wrap/);
    expect(CSS.slice(CSS.indexOf('@media (max-width: 560px)'))).toMatch(/html \.nrl-dock \{ height: auto; flex-wrap: wrap/);
    expect(CSS).toMatch(/html\[data-text-size\] \.nrl-dock-tabs \{ order: 1; flex: 1 1 100%/);
    const narrow = CSS.slice(CSS.indexOf('@media (max-width: 560px)'));
    expect(narrow).toMatch(/\.nrl-dock-tabs \{ order: 1; flex: 1 1 100%/);
    expect(narrow).toMatch(/\.nrl-nav-caret \{ display: none; \}/);
  });

  it("holds ▴'s room on a closed tab at Normal, after the dot; not at Large or Larger, or to 620px, where ▴ takes room only when open (#607)", () => {
    expect(rule('.nrl-nav-room')).toMatch(/order: 1; flex: 0 0 auto; margin-left: -6px; white-space: pre; visibility: hidden/);
    expect(rule('.nrl-dock-tabs > .nrl-btn')).toMatch(/gap: 6px/); // the gap the room's margin takes back
    expect(CSS).toMatch(/\.nrl-dock-tabs > \.nrl-btn:has\(\.nrl-nav-caret\) > \.nrl-nav-room, html\[data-text-size\] \.nrl-nav-room \{ display: none; \}/);
    expect(CSS.slice(CSS.indexOf('@media (max-width: 620px)'))).toMatch(/^@media \(max-width: 620px\) \{[^@]*\n  \.nrl-nav-room \{ display: none; \}/);
  });

  it('gives tab padding back for it on a phone at Normal, under the Large and Larger rules (#607)', () => {
    // #1377: TRAINING and MATCHDAY are longer than the old labels, so a little more comes back.
    expect(CSS).toMatch(/@media \(min-width: 761px\) and \(max-width: 900px\) \{ \.nrl-dock-tabs > \.nrl-btn \{ padding: 0 6px; \} \}/);
    expect(CSS).toMatch(/@media \(min-width: 621px\) and \(max-width: 760px\) \{ \.nrl-dock-tabs > \.nrl-btn \{ padding: 0 5px; letter-spacing: 0.03em; \} \}/);
  });
});

import { beforeEach, afterEach, vi } from 'vitest';
import { createNav } from '../../src/ui/nav';
import { stubDocument, StubNode } from './stubDom';
import { bus, type Events } from '../../src/core/events';
import { el, openScreen, closeScreen, openModal, closeModal, activeScreen, dialogOpen, trackChromeInset } from '../../src/ui/dom';

describe('Club navigation under a required region dialog', () => {
  beforeEach(() => { stubDocument(); bus.clear(); });
  afterEach(() => { closeModal(); closeScreen(); vi.unstubAllGlobals(); });
  it('closes the screen but leaves the decision dialog for the player to answer', () => {
    const nav = createNav();
    nav.registerScreen('squad', 'Squad', () => openScreen(el('div'), undefined, 'squad'));
    nav.open('squad');
    const decision = openModal(el('div'), { class: 'nrl-decisions-modal', region: true });

    // The open tab again: back to the grounds (#1377: no home tab).
    (document.body as unknown as StubNode).querySelector('[data-screen="squad"]')!.click();

    expect(activeScreen()).toBeNull();
    expect(dialogOpen()).toBe(true);
    expect(decision.isConnected).toBe(true);
    nav.destroy();
  });
});

// #607: the dock never moves. A closed tab holds ▴'s room; the open tab's label carries the ▴ itself.
describe('the tabs stay put when one opens (#607)', () => {
  beforeEach(() => { stubDocument(); bus.clear(); });
  afterEach(() => { closeScreen(); vi.unstubAllGlobals(); });
  it('counts CLUB taps, and a way home, even when the grounds are already visible', () => {
    const nav = createNav();
    nav.registerScreen('finance', 'Finance', () => {}, { more: true });
    const body = document.body as unknown as StubNode;
    const before = nav.generation();
    body.querySelector('[data-screen="office"]')!.click();
    const office = nav.generation();
    expect(office).toBeGreaterThan(before);
    body.querySelector('[data-screen="office"]')!.click();
    const closed = nav.generation();
    expect(closed).toBeGreaterThan(office);
    nav.open(HOME_ID);
    expect(nav.generation()).toBeGreaterThan(closed);
    expect(body.querySelector('[data-nav-home]')).toBeNull();
    nav.destroy();
  });

  it('invalidates a pending screen on kickoff or a bye even with no screen or dialog open', () => {
    const nav = createNav();
    const before = nav.generation();
    bus.emit('match:started', {} as Events['match:started']);
    const kickoff = nav.generation();
    expect(kickoff).toBeGreaterThan(before);
    bus.emit('week:advanced', { week: 8, season: 1 });
    const bye = nav.generation();
    expect(bye).toBeGreaterThan(kickoff);
    nav.destroy();
    bus.emit('week:advanced', { week: 9, season: 1 });
    bus.emit('match:started', {} as Events['match:started']);
    expect(nav.generation()).toBe(bye);
  });

  it('counts dialog open and close transitions as navigation ownership changes', () => {
    const nav = createNav();
    const before = nav.generation();
    openModal(el('div'));
    const opened = nav.generation();
    closeModal();
    expect(opened).toBeGreaterThan(before);
    expect(nav.generation()).toBeGreaterThan(opened);
    nav.destroy();
  });

  it("every tab has ▴'s room from the start; ▴ itself is in the open tab's label only", () => {
    const nav = createNav();
    nav.registerScreen('squad', 'Squad', () => openScreen(el('div'), undefined, 'squad'));
    nav.registerScreen('events', 'Season', () => openScreen(el('div'), undefined, 'events'));
    nav.registerScreen('staff', 'Staff & Board', () => {}, { more: true });
    const body = document.body as unknown as StubNode;
    const ids = ['squad', 'events', 'office'];
    const tab = (id: string): StubNode => body.querySelector(`[data-screen="${id}"]`)!;
    const rooms = (): (string | null)[] => ids.map((id) => tab(id).querySelector('.nrl-nav-room')?.textContent ?? null);
    const labels = (): string[] => ids.map((id) => tab(id).querySelector('.nrl-nav-label')!.textContent);
    const everyRoom = [' ▴', ' ▴', ' ▴'];
    expect([rooms(), labels()]).toEqual([everyRoom, ['SQUAD', 'SEASON', 'CLUB']]);
    // The room is as wide as what an open label gains: the same text.
    expect(tabText('Squad', true)).toBe(`${tabText('Squad', false)}${rooms()[0]}`);

    tab('squad').click();
    expect(tab('squad').getAttribute('aria-current')).toBe('page');
    expect([rooms(), labels()]).toEqual([everyRoom, ['SQUAD ▴', 'SEASON', 'CLUB']]);
    expect(tab('squad').querySelector('.nrl-nav-caret')!.textContent).toBe(' ▴');
    tab('office').click(); // CLUB's sheet over the grounds: the screen closes first
    expect([rooms(), labels()]).toEqual([everyRoom, ['SQUAD', 'SEASON', 'CLUB ▴']]);
    tab('office').click(); // and again: back to the grounds
    expect([rooms(), labels()]).toEqual([everyRoom, ['SQUAD', 'SEASON', 'CLUB']]);
    // The room is after the label in the tab, the alert dot after both: CSS (order) draws the dot between.
    nav.setDot('squad', true, 'Squad — 1 contract ends within 4 weeks');
    expect(tab('squad').children.map((c) => c.className)).toEqual(['nrl-nav-label', 'nrl-nav-room', 'nrl-nav-dot']);
    // What a tab says is its aria-label, so the hidden ▴ is never read out.
    expect(tab('squad').getAttribute('aria-label')).toBe('Squad — 1 contract ends within 4 weeks');
    expect(tab('events').getAttribute('aria-label')).toBe('Season');
    nav.destroy();
  });

  it('sends tab_viewed for a tab that opens and for CLUB, not for a tap that closes', () => {
    const seen: string[] = [];
    const nav = createNav({ onTabView: (id) => seen.push(id) });
    nav.registerScreen('squad', 'Squad', () => openScreen(el('div'), undefined, 'squad'));
    nav.registerScreen('finance', 'Finance', () => {}, { more: true });
    const body = document.body as unknown as StubNode;
    body.querySelector('[data-screen="squad"]')!.click();
    body.querySelector('[data-screen="squad"]')!.click();
    body.querySelector('[data-screen="office"]')!.click();
    body.querySelector('[data-screen="office"]')!.click();
    nav.open('squad');
    expect(seen).toEqual(['squad', OFFICE_ID]);
    nav.destroy();
  });
});

describe('the ⚙ menu and open() for CLUB and the grounds (#1377)', () => {
  beforeEach(() => { stubDocument(); bus.clear(); });
  afterEach(() => { closeScreen(); vi.unstubAllGlobals(); });
  it('holds Guide, Settings and Save & quit, not as tabs or tiles; each opens its own', () => {
    const nav = createNav();
    const opened: string[] = [];
    for (const [id, label] of [['help', 'Guide'], ['settings', 'Settings'], ['quit', 'Save & quit']] as const) {
      nav.registerScreen(id, label, () => opened.push(id), { gear: true });
    }
    nav.registerScreen('finance', 'Finance', () => {}, { more: true });
    const body = document.body as unknown as StubNode;
    const gear = body.querySelector('[data-nav-gear]')!;
    const menu = body.querySelector('[role="menu"]');
    expect(gear.parentNode!.hidden).toBe(false);
    expect(body.querySelector('.nrl-gear-menu')!.hidden).toBe(true);
    gear.click();
    expect(gear.getAttribute('aria-expanded')).toBe('true');
    const items = body.querySelector('.nrl-gear-menu')!.children;
    expect(items.map((b) => b.textContent)).toEqual(['Guide', 'Settings', 'Save & quit']);
    expect(items.map((b) => b.getAttribute('role'))).toEqual(['menuitem', 'menuitem', 'menuitem']);
    items[1]!.click();
    expect(opened).toEqual(['settings']);
    expect(body.querySelector('.nrl-gear-menu')!.hidden).toBe(true);
    // Not in the dock's tabs, nor among CLUB's tiles.
    expect(body.querySelectorAll('.nrl-office-name').map((n) => n.textContent)).toEqual(['Finance']);
    expect(menu).not.toBeNull();
    nav.open('help');
    expect(opened).toEqual(['settings', 'help']);
    nav.destroy();
    expect(body.querySelector('[data-nav-gear]')).toBeNull();
  });

  it('consumes Back over Squad, restores gear focus, and lets the second Back close Squad', () => {
    const nav = createNav();
    nav.registerScreen('squad', 'Squad', () => openScreen(el('div'), undefined, 'squad'));
    nav.registerScreen('help', 'Guide', () => {}, { gear: true });
    nav.open('squad');
    const body = document.body as unknown as StubNode;
    const gear = body.querySelector('[data-nav-gear]')!;
    const focus = vi.spyOn(gear, 'focus');
    gear.click();
    expect(closeTopMost()).toBe(true);
    expect(gear.getAttribute('aria-expanded')).toBe('false');
    expect(focus).toHaveBeenCalledOnce();
    expect(activeScreen()).not.toBeNull();
    expect(closeTopMost()).toBe(true);
    expect(activeScreen()).toBeNull();
    nav.destroy();
  });

  it("opens CLUB's tiles with open('office'), and the grounds with open('club')", () => {
    const nav = createNav();
    nav.registerScreen('squad', 'Squad', () => openScreen(el('div'), undefined, 'squad'));
    nav.registerScreen('finance', 'Finance', () => {}, { more: true });
    const body = document.body as unknown as StubNode;
    const sheet = body.querySelector('[id="nrl-nav-sheet"]')!;
    nav.open('squad');
    expect(activeScreen()).not.toBeNull();
    nav.open(OFFICE_ID);
    expect(activeScreen()).toBeNull();
    expect(sheet.hidden).toBe(false);
    expect(body.querySelector('[data-nav-more]')!.getAttribute('aria-expanded')).toBe('true');
    nav.open('squad');
    expect(sheet.hidden).toBe(true);
    nav.open(HOME_ID);
    expect(activeScreen()).toBeNull();
    nav.destroy();
  });
});

describe('the ✉ inbox beside ⚙ (#1378)', () => {
  beforeEach(() => { stubDocument(); bus.clear(); });
  afterEach(() => { closeScreen(); vi.unstubAllGlobals(); });
  it('reads a plain ✉, or the red pill "✉ n TO ANSWER" while decisions wait', () => {
    expect(inboxView(0)).toEqual({ text: '✉', label: 'Inbox', pending: false });
    expect(inboxView(1)).toEqual({ text: '✉ 1 TO ANSWER', label: 'Inbox, 1 decision to answer', pending: true });
    expect(inboxView(2)).toMatchObject({ text: '✉ 2 TO ANSWER', label: 'Inbox, 2 decisions to answer' });
  });

  it('mounts the initial tabs once and still replaces a screen immediately after boot', () => {
    const pick = vi.fn();
    const nav = createNav({}, initial => {
      initial.registerScreen('squad', 'Squad', () => {});
      initial.registerScreen('finance', 'Finance', () => {}, { more: true });
      initial.registerScreen('news', 'News', () => {}, { inbox: true });
      initial.registerScreen('settings', 'Settings', () => {}, { gear: true });
      expect(initial.el.childElementCount).toBe(0);
    });
    expect(nav.el.childElementCount).toBe(2);
    expect(document.querySelector<HTMLElement>('[data-nav-inbox]')!.hidden).toBe(false);
    const first = nav.el.querySelector('[data-screen="squad"]');
    nav.registerScreen('squad', 'New squad', pick);
    const replacement = nav.el.querySelector<HTMLButtonElement>('[data-screen="squad"]')!;
    expect(replacement).not.toBe(first);
    replacement.click();
    expect(pick).toHaveBeenCalledOnce();
    nav.destroy();
  });

  it('uses observed border-box widths in an animation frame without forcing layout at startup', () => {
    let reportWidth = (_width: number): void => {};
    const observe = vi.fn();
    const disconnect = vi.fn();
    const frames: FrameRequestCallback[] = [];
    const cancelFrame = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
      observe = observe;
      disconnect = disconnect;
      constructor(callback: (entries: Pick<ResizeObserverEntry, 'borderBoxSize'>[]) => void) {
        reportWidth = (width) => callback([{ borderBoxSize: [{ inlineSize: width, blockSize: 32 }] }]);
      }
    });
    vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
    vi.stubGlobal('cancelAnimationFrame', cancelFrame);
    const nav = createNav();
    const inbox = document.querySelector('[data-nav-inbox]')!;
    expect(observe).toHaveBeenCalledWith(inbox, { box: 'border-box' });
    const readWidth = vi.fn(() => 40);
    Object.defineProperty(inbox, 'offsetWidth', { get: readWidth });
    const publish = vi.spyOn(document.documentElement.style, 'setProperty');
    nav.registerScreen('news', 'News', () => {}, { inbox: true });
    reportWidth(40);
    expect(publish).not.toHaveBeenCalled();
    frames.shift()!(0);
    expect(publish).toHaveBeenLastCalledWith('--nrl-inbox-w', '48px');
    nav.setBadge('news', 2);
    expect(readWidth).not.toHaveBeenCalled();
    reportWidth(132);
    expect(publish).toHaveBeenCalledTimes(1);
    frames.shift()!(0);
    expect(publish).toHaveBeenLastCalledWith('--nrl-inbox-w', '140px');
    expect(readWidth).not.toHaveBeenCalled();
    reportWidth(144);
    nav.destroy();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(cancelFrame).toHaveBeenCalledWith(1);
    expect(publish).toHaveBeenLastCalledWith('--nrl-inbox-w', '');
  });

  it('measures a changed badge when ResizeObserver is unavailable', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    const nav = createNav();
    const inbox = document.querySelector('[data-nav-inbox]')!;
    Object.defineProperty(inbox, 'offsetWidth', {
      get: () => inbox.hasAttribute('data-inbox-pending') ? 128 : 40,
    });
    const publish = vi.spyOn(document.documentElement.style, 'setProperty');
    nav.registerScreen('news', 'News', () => {}, { inbox: true });
    expect(publish).toHaveBeenLastCalledWith('--nrl-inbox-w', '48px');
    nav.setBadge('news', 1);
    expect(publish).toHaveBeenLastCalledWith('--nrl-inbox-w', '136px');
    nav.setBadge('news', 0);
    expect(publish).toHaveBeenLastCalledWith('--nrl-inbox-w', '48px');
    nav.destroy();
  });

  it('is no tab and no tile; its count is the pill; a tap opens it and a second closes it', () => {
    const nav = createNav();
    nav.registerScreen('news', 'News', () => openScreen(el('div'), undefined, 'news'), { inbox: true });
    nav.registerScreen('help', 'Guide', () => {}, { gear: true });
    nav.registerScreen('finance', 'Finance', () => {}, { more: true });
    const body = document.body as unknown as StubNode;
    const inbox = body.querySelector('[data-nav-inbox]')!;
    // Beside ⚙, top right; not among the tabs or CLUB's tiles.
    expect(inbox.parentNode).toBe(body.querySelector('[data-nav-gear]')!.parentNode);
    expect(inbox.hidden).toBe(false);
    expect(body.querySelectorAll('.nrl-office-name').map((n) => n.textContent)).toEqual(['Finance']);
    expect(body.querySelectorAll('[data-screen="news"]')).toEqual([]);
    expect(inbox.textContent).toBe('✉');
    expect(inbox.hasAttribute('data-inbox-pending')).toBe(false);
    nav.setBadge('news', 1);
    expect(inbox.textContent).toBe('✉ 1 TO ANSWER');
    expect(inbox.hasAttribute('data-inbox-pending')).toBe(true);
    expect(inbox.getAttribute('aria-label')).toBe('Inbox, 1 decision to answer');
    nav.setBadge('news', 0);
    expect(inbox.textContent).toBe('✉');
    inbox.click();
    expect(activeScreen()).not.toBeNull();
    expect(inbox.getAttribute('aria-current')).toBe('page');
    inbox.click();
    expect(activeScreen()).toBeNull();
    // open('news') and ui:openScreen keep working for the key.
    nav.open('news');
    expect(activeScreen()).not.toBeNull();
    nav.destroy();
  });
});

describe('Office locks (#482)', () => {
  beforeEach(() => { stubDocument(); bus.clear(); });
  afterEach(() => vi.unstubAllGlobals());
  it('keeps a locked tile dimmed with its reason; tapping explains, direct open bypasses; unlocking restores the tile', () => {
    const nav = createNav();
    const open = vi.fn();
    let reason: string | null = 'Opens after your first home game';
    nav.registerScreen('finance', 'Finance', open, { more: true, locked: () => reason, status: () => ({ text: '+$100 / week', attn: true }) });
    const body = document.body as unknown as StubNode;
    const office = body.querySelector('[data-nav-more]')!;
    const tile = body.querySelector('[data-screen="finance"]')!;
    office.click();
    expect(tile.classList.contains('nrl-office-locked')).toBe(true);
    expect(tile.getAttribute('aria-disabled')).toBe('true');
    expect(tile.textContent).toContain(reason);
    expect(tile.querySelector('.nrl-office-status')?.hasAttribute('data-attn')).toBe(false);
    const notify = vi.fn(); bus.on('ui:notify', notify);
    tile.click();
    expect(open).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith({ text: reason, kind: 'info' });
    nav.open('finance');
    expect(open).toHaveBeenCalledTimes(1);
    reason = null; office.click();
    expect(tile.classList.contains('nrl-office-locked')).toBe(false);
    expect(tile.hasAttribute('aria-disabled')).toBe(false);
    expect(tile.textContent).toContain('+$100 / week');
    tile.click(); expect(open).toHaveBeenCalledTimes(2);
    nav.destroy();
  });
  it('leaves a tile without a lock callback unchanged', () => {
    const nav = createNav(); const open = vi.fn();
    nav.registerScreen('contracts', 'Contracts', open, { more: true });
    const body = document.body as unknown as StubNode;
    body.querySelector('[data-nav-more]')!.click();
    const tile = body.querySelector('[data-screen="contracts"]')!;
    expect(tile.hasAttribute('aria-disabled')).toBe(false);
    tile.click(); expect(open).toHaveBeenCalledOnce();
    nav.destroy();
  });
});

// Escape closes the open screen, but not from under a dialog drawn over it. A full-screen dialog has no
// backdrop, so the old backdrop check missed it and the opening pack dropped out on Escape.
describe('Escape under a full-screen dialog', () => {
  beforeEach(() => { stubDocument(); bus.clear(); });
  afterEach(() => { closeModal(); closeScreen(); vi.unstubAllGlobals(); });
  it('closes the screen on Escape, but not while a full-screen dialog is open over it', () => {
    const keys: ((e: { key: string }) => void)[] = [];
    (document as unknown as { addEventListener: (ev: string, fn: (e: { key: string }) => void) => void }).addEventListener = (ev, fn) => { if (ev === 'keydown') keys.push(fn); };
    const nav = createNav();
    openScreen(el('div'), undefined, 'squad');
    openModal(el('div'), { fullScreen: true });
    expect(dialogOpen()).toBe(true);
    for (const press of keys) press({ key: 'Escape' });
    expect(activeScreen()).not.toBeNull();
    closeModal();
    for (const press of keys) press({ key: 'Escape' });
    expect(activeScreen()).toBeNull();
    nav.destroy();
  });
});

describe('chrome insets', () => {
  beforeEach(stubDocument);
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    { cssVar: '--nrl-week-receipt-h', options: {}, immediate: true, deferred: false },
    { cssVar: '--nrl-hud-h', options: { observeFirst: true }, immediate: false, deferred: false },
    { cssVar: '--nrl-tray-h', options: { defer: true }, immediate: false, deferred: true },
  ])('measures and clears $cssVar', ({ cssVar, options, immediate, deferred }) => {
    let reportHeight = (_height: number): void => {};
    const observe = vi.fn();
    const disconnect = vi.fn();
    const frames: FrameRequestCallback[] = [];
    const cancelFrame = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
      observe = observe;
      disconnect = disconnect;
      constructor(callback: (entries: Pick<ResizeObserverEntry, 'borderBoxSize'>[]) => void) {
        reportHeight = height => callback([{ borderBoxSize: [{ inlineSize: 96, blockSize: height }] }]);
      }
    });
    vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
    vi.stubGlobal('cancelAnimationFrame', cancelFrame);
    const node = el('div');
    const readHeight = vi.fn(() => 40);
    Object.defineProperty(node, 'offsetHeight', { get: readHeight });
    const publish = vi.spyOn(document.documentElement.style, 'setProperty');

    const stop = trackChromeInset(node, cssVar, options);
    expect(observe.mock.calls[0]?.[0]).toBe(node);
    expect(observe.mock.calls[0]?.[1]).toEqual({ box: 'border-box' });
    if (immediate) expect(publish).toHaveBeenLastCalledWith(cssVar, '40px');
    else expect(publish).not.toHaveBeenCalled();
    reportHeight(36.6);
    if (deferred) {
      expect(publish).not.toHaveBeenCalled();
      frames.shift()!(0);
    }
    expect(publish).toHaveBeenLastCalledWith(cssVar, '37px');
    expect(readHeight).toHaveBeenCalledTimes(immediate ? 1 : 0);

    reportHeight(54);
    if (deferred) expect(publish).toHaveBeenLastCalledWith(cssVar, '37px');
    else expect(publish).toHaveBeenLastCalledWith(cssVar, '54px');
    stop();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(cancelFrame).toHaveBeenCalledTimes(deferred ? 1 : 0);
    expect(publish).toHaveBeenLastCalledWith(cssVar, '0px');
  });

  it('publishes the initial inset synchronously without an observer', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    const node = el('div');
    Object.defineProperty(node, 'offsetHeight', { value: 40 });
    const publish = vi.spyOn(document.documentElement.style, 'setProperty');
    const stop = trackChromeInset(node, '--nrl-hud-h', { observeFirst: true });
    expect(publish).toHaveBeenLastCalledWith('--nrl-hud-h', '40px');
    stop();
    expect(publish).toHaveBeenLastCalledWith('--nrl-hud-h', '0px');
  });
});
