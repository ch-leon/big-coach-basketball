import { describe, it, expect } from 'vitest';
import { heldRows, type GoneRow } from '../../../src/ui/screens/contracts';
import { FINANCE_CSS } from '../../../src/ui/screens/finance';
import type { Player } from '../../../src/core/state';

const p = (id: string): Player => ({ id, name: id.toUpperCase() } as Player);

describe('heldRows (#350 F3)', () => {
  it('keeps the order the screen opened with, whatever the rows are sorted by now', () => {
    // A renewed B now sorts last; it keeps its place.
    expect(heldRows(['a', 'b', 'c'], [p('a'), p('c'), p('b')], new Map()).map((r) => r.kind === 'player' && r.player.id))
      .toEqual(['a', 'b', 'c']);
  });

  it('a released or sold player leaves his row behind', () => {
    const gone = new Map<string, GoneRow>([['b', { text: 'B · released', done: 'Released ✓' }]]);
    const rows = heldRows(['a', 'b', 'c'], [p('a'), p('c')], gone);
    expect(rows.map((r) => r.kind)).toEqual(['player', 'gone', 'player']);
    expect(rows[1]).toMatchObject({ kind: 'gone', id: 'b', done: 'Released ✓' });
  });

  it('a player who arrives while it is open goes after the rest; one who left otherwise drops out', () => {
    const rows = heldRows(['a', 'b'], [p('n'), p('a')], new Map());
    expect(rows.map((r) => r.kind === 'player' && r.player.id)).toEqual(['a', 'n']);
  });
});

// Broadcast Quiet: the Contracts sheet's summary line.
import { contractsSummary } from '../../../src/ui/screens/contracts';

describe('contractsSummary', () => {
  it('counts the squad, the deals ending within the window and the wage bill as paid', () => {
    const squad = [{ contractWeeks: 3, wage: 1000 }, { contractWeeks: 8, wage: 1500 }, { contractWeeks: 30, wage: 2000 }];
    expect(contractsSummary(squad)).toBe('3 players · 2 end within 8 wks · cap $0 this season');
    const dealt = squad.map((p, i) => ({ ...p, deal: { salary: (i + 1) * 1000, startSeason: 1, endSeason: 1 } }));
    expect(contractsSummary(dealt, 1)).toBe('3 players · 2 end within 8 wks · cap $6,000 this season');
  });
});

// Layout is checked in WebKit by scripts/e2e-webkit.mjs (runFlow); these pin the CSS.
describe('the table at a larger Text size (#350, #371)', () => {
  it('takes the narrow table by a rem width, so it scales with the text', () => {
    expect(FINANCE_CSS).toContain('@container (max-width: 47.5rem)');
    expect(FINANCE_CSS).not.toMatch(/@container \(max-width: \d+px\)/);
  });

  it('moves the position under the name when even that is too wide, keeping a gone row\'s Released ✓', () => {
    const i = FINANCE_CSS.indexOf('@container (max-width: 38rem)');
    expect(i).toBeGreaterThan(FINANCE_CSS.indexOf('@container (max-width: 47.5rem)'));
    const block = FINANCE_CSS.slice(i, FINANCE_CSS.indexOf('\n}', i));
    expect(block).toContain('tr:not(.nrl-contract-gone) > :is(th, td):nth-child(2) { display: none; }');
    expect(block).toContain('.nrl-contract-pos { display: block; }');
    expect(FINANCE_CSS).toContain('.nrl-contract-pos { display: none; }');
  });

  it("puts each action's label over its amount at the narrowest (568px at Larger), armed labels too", () => {
    const i = FINANCE_CSS.indexOf('@container (max-width: 27rem)');
    expect(i).toBeGreaterThan(FINANCE_CSS.indexOf('@container (max-width: 38rem)'));
    const block = FINANCE_CSS.slice(i, FINANCE_CSS.indexOf('\n}', i));
    expect(block).toMatch(/\.nrl-contract-actions \.nrl-btn \{[^}]*white-space: normal/);
  });

  it('keeps ◂ FINANCE its full width, so its label never runs into the title', () => {
    expect(FINANCE_CSS).toContain('.nrl-contracts .nrl-screen-titles > .nrl-back { flex: 0 0 auto; }');
  });
});

// #612: the name column gives way at every width, and the armed look is dom.ts's, shared with the player page.
import { CSS, ARMED_CLASS, ARMED_MS } from '../../../src/ui/dom';

describe('the table at every width (#612)', () => {
  it('sizes to the sheet, not its content: the name cell takes what the others leave, and its lines end in "…"', () => {
    const wide = FINANCE_CSS.slice(0, FINANCE_CSS.indexOf('@container (max-width: 47.5rem)'));
    expect(wide).toContain('.nrl-contracts-table td.nrl-contract-info { max-width: 0; width: 100%; }');
    expect(wide).toContain('.nrl-contract-name, .nrl-contract-meta { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }');
    expect(FINANCE_CSS).not.toMatch(/\.nrl-contracts-table \{[^}]*min-width/);
  });

  it('leaves the armed look to the shared button class', () => {
    expect(FINANCE_CSS).not.toContain('armed');
    expect(CSS).toContain(`.nrl-btn.${ARMED_CLASS}, .nrl-btn.${ARMED_CLASS}:hover:not(:disabled), .nrl-btn.${ARMED_CLASS}:active:not(:disabled) {\n  background: rgba(255, 138, 61, 0.16); color: var(--nrl-neg);`);
  });
});

// The screen itself on the stand-in DOM (tests/ui/stubDom.ts): the two-tap guard's wait.
import { afterEach, beforeEach, vi } from 'vitest';
import { StubNode, stubDocument } from '../stubDom';
import { createNewGame, getState } from '../../../src/core/state';
import { bus } from '../../../src/core/events';
import { initLeague } from '../../../src/systems/fixtures';
import { openContractsScreen } from '../../../src/ui/screens/contracts';

const slot = vi.hoisted(() => ({ screen: null as unknown, close: null as (() => void) | null }));
vi.mock('../../../src/ui/dom', async (original) => ({
  ...await original<typeof import('../../../src/ui/dom')>(),
  ensureStyles: () => {},
  openScreen: (screen: unknown, close: () => void) => { slot.close?.(); slot.screen = screen; slot.close = close; },
}));

describe('Sell and Release disarm (#612)', () => {
  /** The document's pointerdown listeners (armGuard's, in the capture phase). */
  let downs: ((e: unknown) => void)[] = [];
  const rows = () => (slot.screen as StubNode).querySelectorAll('[data-contract]');
  const buttons = (row: number) => rows()[row]!.all().filter((n) => n.tagName === 'BUTTON');
  const release = (row: number) => buttons(row)[1]!;
  const sell = (row: number) => buttons(row)[2]!;
  /** A finger down on `node` (null: somewhere that is no button). */
  const pointerdown = (node: StubNode | null) => {
    const target = { closest: (sel: string) => (node?.classList.contains(sel.slice(1)) ? node : null) };
    for (const fn of [...downs]) fn({ target });
  };

  beforeEach(() => {
    bus.clear(); stubDocument(); createNewGame('Test Club', 1);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] }); // armedTap reads performance.now
    downs = [];
    Object.assign(document, {
      addEventListener: (ev: string, fn: (e: unknown) => void, capture?: boolean) => { expect([ev, capture]).toEqual(['pointerdown', true]); downs.push(fn); },
      removeEventListener: (_ev: string, fn: (e: unknown) => void) => { downs = downs.filter((d) => d !== fn); },
    });
    getState().money = 500000;
    openContractsScreen();
  });
  afterEach(() => { slot.close?.(); slot.close = null; vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('no buyer explains the refusal and leaves the player and funds unchanged', () => {
    const id = rows()[0]!.attrs['data-contract']!;
    const n = getState().squad.length;
    const money = getState().money;
    expect(sell(0).textContent).toBe('NO BUYER');
    sell(0).click();
    expect(sell(0).textContent).toBe('NO BUYER');
    expect((slot.screen as StubNode).words()).toContain('No club');
    expect((slot.screen as StubNode).querySelector('[data-sale-confirm]')).toBeNull();
    vi.advanceTimersByTime(400);
    sell(0).click();
    expect(getState().squad.some((p) => p.id === id)).toBe(true);
    expect(getState().squad).toHaveLength(n);
    expect(getState().money).toBe(money);
  });

  it('a funded sale opens its actual quote, cancels safely, then leaves a sold row after confirmation', () => {
    initLeague(getState());
    const s = getState(); const p = s.squad[0]!;
    p.stats = { speed: 90, strength: 90, stamina: 90, handling: 90, shooting: 90, hoopsIQ: 90 };
    p.deal = { salary: 1000, startSeason: 1, endSeason: 1 };
    for (const c of s.league.clubs) if (c.squad) {
      c.cash = 1000000; c.squad = c.squad.map(x => ({ ...x, deal: { salary: 1000, startSeason: 1, endSeason: 3 } }));
    }
    openContractsScreen();
    const screen = slot.screen as StubNode; const before = structuredClone(getState());
    screen.querySelector(`[data-contract-sell="${p.id}"]`)!.click();
    expect(screen.words()).toContain('Deal unchanged');
    screen.querySelector('[data-sale-cancel]')!.click(); expect(getState()).toEqual(before);
    screen.querySelector(`[data-contract-sell="${p.id}"]`)!.click();
    screen.querySelector('[data-sale-confirm]')!.click();
    expect(screen.querySelector(`[data-contract-gone="${p.id}"]`)!.words()).toContain('sold to');
    expect(getState().squad.some(x => x.id === p.id)).toBe(false);
  });

  it('the same for Release: 150ms is ignored, 300ms goes through (#617)', () => {
    const id = rows()[1]!.attrs['data-contract']!;
    release(1).click();
    vi.advanceTimersByTime(150);
    release(1).click();
    expect(release(1).textContent).toBe('REALLY RELEASE?');
    expect(getState().squad.some((p) => p.id === id)).toBe(true);
    vi.advanceTimersByTime(150);
    release(1).click();
    expect(getState().squad.some((p) => p.id === id)).toBe(false);
  });

  it('four seconds on it is back as it was, in place: no row is rebuilt, and the next tap only arms again', () => {
    const n = getState().squad.length;
    const rest = release(1).textContent;
    release(1).click();
    expect(release(1).textContent).toBe('REALLY RELEASE?');
    const [row, btn] = [rows()[1]!, release(1)];
    vi.advanceTimersByTime(ARMED_MS);
    expect(rows()[1]).toBe(row);
    expect(release(1)).toBe(btn);
    expect(btn.textContent).toBe(rest);
    expect(btn.classList.contains(ARMED_CLASS)).toBe(false);
    expect(btn.classList.contains('nrl-btn-danger')).toBe(true);
    expect(downs).toHaveLength(0);
    release(1).click();
    expect(release(1).textContent).toBe('REALLY RELEASE?');
    expect(getState().squad).toHaveLength(n);
  });

  it('a finger down anywhere else disarms a release in place; one on the armed button does not', () => {
    const n = getState().squad.length;
    const rest = release(1).textContent;
    release(1).click();
    const btn = release(1);
    pointerdown(btn);
    expect(btn.classList.contains(ARMED_CLASS)).toBe(true);
    pointerdown(release(0)); // another button
    expect(release(1)).toBe(btn);
    expect(btn.textContent).toBe(rest);
    expect(btn.classList.contains(ARMED_CLASS)).toBe(false);
    expect(downs).toHaveLength(0);
    release(1).click();
    pointerdown(null); // the sheet, a scroll
    expect(release(1).classList.contains(ARMED_CLASS)).toBe(false);
    release(1).click(); // armed again, not released
    expect(getState().squad).toHaveLength(n);
  });

  it('survives a re-render while armed, and a wait that was called off never disarms the next one', () => {
    release(0).click();
    vi.advanceTimersByTime(3000);
    pointerdown(release(2)); // the tap that arms another row's release: finger down, then the click
    release(2).click();
    expect(release(0).classList.contains(ARMED_CLASS)).toBe(false);
    bus.emit('state:changed', undefined as never);
    expect(release(2).textContent).toBe('REALLY RELEASE?');
    vi.advanceTimersByTime(ARMED_MS - 1); // the first wait's four seconds are long gone
    expect(release(2).classList.contains(ARMED_CLASS)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(release(2).classList.contains(ARMED_CLASS)).toBe(false);
    expect(release(2).textContent).toMatch(/^RELEASE /);
  });

  it('closing the sheet calls the wait off', () => {
    release(0).click();
    expect(downs).toHaveLength(1);
    slot.close!();
    slot.close = null;
    expect(downs).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('when each deal ends (SuperCOOKED §6 "Ends season n")', () => {
  beforeEach(() => {
    bus.clear(); stubDocument(); createNewGame('Test Club', 1);
    Object.assign(document, { addEventListener: () => {}, removeEventListener: () => {} });
  });
  afterEach(() => { slot.close?.(); slot.close = null; vi.unstubAllGlobals(); });

  it('names the season a deal ends, and keeps the weeks, in amber, for one about to lapse', () => {
    const [later, soon] = getState().squad;
    later!.contractWeeks = 19; later!.deal = { salary: 1000, startSeason: 1, endSeason: 2 };
    soon!.contractWeeks = 3; soon!.deal = { salary: 1000, startSeason: 1, endSeason: 1 };
    openContractsScreen();
    const screen = slot.screen as StubNode;
    const head = screen.all().filter((n) => n.tagName === 'TH').map((th) => th.textContent);
    expect(head).toContain('Ends');
    expect(head).not.toContain('Left');
    const ends = (id: string) => screen.querySelector(`[data-contract="${id}"]`)!.children[3]!;
    expect(ends(later!.id).textContent).toBe('S2');
    expect(ends(later!.id).getAttribute('title')).toBe('Ends season 2 · 19 weeks left on this deal');
    expect(ends(later!.id).classList.contains('nrl-contract-soon')).toBe(false);
    expect(ends(soon!.id).textContent).toBe('3 wks');
    expect(ends(soon!.id).classList.contains('nrl-contract-soon')).toBe(true);
  });
});
