import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubDocument, type StubNode } from '../stubDom';
import { createNewGame, getState, setState } from '../../../src/core/state';
import { bus } from '../../../src/core/events';
import { overallRating, playerStars } from '../../../src/data/player';
import { starsLabel } from '../../../src/ui/parts';
import { initLeague } from '../../../src/systems/fixtures';
import { openLineupScreen } from '../../../src/ui/screens/lineup';

beforeEach(() => { bus.clear(); stubDocument(); createNewGame('Bench Test', 600); initLeague(getState()); });
afterEach(() => { bus.clear(); vi.unstubAllGlobals(); });

describe('Lineup bench tiles (#600)', () => {
  it('show the overall as stars, never an unrounded number', () => {
    const s = getState();
    const benched = s.lineup.bench.map((id) => s.squad.find((p) => p.id === id)!);
    expect(benched.length).toBeGreaterThan(0);
    // An average of four stats that is not whole, and not exact in floating point: 46.65000000000002.
    Object.assign(benched[0]!.stats, { speed: 46.6, strength: 46.6, stamina: 46.7, handling: 46.7, shooting: 46.7, hoopsIQ: 46.7 });
    expect(Number.isInteger(overallRating(benched[0]!))).toBe(false);
    openLineupScreen();
    const body = document.body as unknown as StubNode;
    // SuperCOOKED 30: a bench card shows stars, not the number; nothing unrounded leaks into it.
    benched.forEach((p, i) => {
      const card = body.querySelector(`[data-spot="b${i}"]`)!;
      expect(card.querySelector('.nrl-stars')!.attrs['aria-label']).toBe(starsLabel(playerStars(p)));
      expect(card.textContent).not.toMatch(/\d\.\d/);
    });
  });
});

describe('Reserves empty state (#1078)', () => {
  it('explains an empty reserves list and leaves the bench usable', () => {
    const s = getState();
    const bench = s.lineup.bench.filter((id): id is string => id !== null).slice(0, 2);
    expect(bench).toHaveLength(2);
    const picked = new Set([...s.lineup.starters, ...bench]);
    const squad = s.squad.filter((p) => picked.has(p.id));
    expect(squad).toHaveLength(11);
    setState({ squad, lineup: { ...s.lineup, bench } });

    openLineupScreen();
    const body = document.body as unknown as StubNode;
    const reserves = body.querySelector('[data-side-tab="reserves"]')!;
    expect(reserves.textContent).toBe('Reserves 0');
    reserves.click();
    try {
      expect(body.querySelector('.nrl-side-cards')!.textContent).toContain('No reserves. Everyone in the squad is in the nine or on the bench. Sign more from Recruit.');
    } finally {
      body.querySelector('[data-side-tab="bench"]')!.click();
    }
    expect(body.querySelector('[data-spot="b0"]')).not.toBeNull();
    expect(body.querySelector('.nrl-side-cards')!.textContent).not.toContain('No reserves');
  });
});

describe('Long press to swap on touch (#731 review)', () => {
  /** Fire `ev`'s listeners on a stub node, as the browser would. */
  const fire = (node: StubNode, ev: string): void => {
    for (const fn of (node as unknown as { listeners: Record<string, (() => void)[]> }).listeners[ev] ?? []) fn();
  };
  afterEach(() => { vi.useRealTimers(); });

  it('keeps the swap open when the press\'s click lands on the re-rendered card', () => {
    vi.useFakeTimers();
    openLineupScreen();
    const body = document.body as unknown as StubNode;
    const first = body.querySelector('[data-spot="s0"]')!;
    fire(first, 'pointerdown');
    vi.advanceTimersByTime(450);
    // The hold opened the swap and drew the field again: the finger lifts over a new card.
    const again = body.querySelector('[data-spot="s0"]')!;
    expect(again).not.toBe(first);
    expect(again.attrs['data-selected']).toBe('');
    fire(again, 'pointerup');
    again.click();
    expect(body.querySelector('[data-spot="s0"]')!.attrs['data-selected']).toBe('');
  });

  it('a mouse hold sends no click, so the next tap still works', () => {
    vi.useFakeTimers();
    openLineupScreen();
    const body = document.body as unknown as StubNode;
    fire(body.querySelector('[data-spot="s0"]')!, 'pointerdown');
    vi.advanceTimersByTime(450);
    fire(body.querySelector('[data-spot="s0"]')!, 'pointerup');
    // A fresh tap on the same card, while swapping, picks it again: the swap closes.
    const card = body.querySelector('[data-spot="s0"]')!;
    fire(card, 'pointerdown');
    vi.advanceTimersByTime(100);
    fire(card, 'pointerup');
    card.click();
    expect(body.querySelector('[data-spot="s0"]')!.attrs['data-selected']).toBeUndefined();
  });
});

describe('Pitch tile names', () => {
  it('keeps shared surnames distinguishable by initial and by slot when initials match', () => {
    const { lineup, squad } = getState();
    ['Alex Trescothick', 'Avery Trescothick', 'Arlo Trescothick', 'Blake Trescothick'].forEach((name, slot) => {
      squad.find((p) => p.id === lineup.starters[slot])!.name = name;
    });

    openLineupScreen();

    const body = document.body as unknown as StubNode;
    const labels = lineup.starters.slice(0, 4).map((_, slot) =>
      body.querySelector(`[data-spot="s${slot}"]`)!.querySelector('.nrl-pcard-name')!.textContent);
    expect(labels).toEqual(['FB · A. Trescothick', 'W1 · A. Trescothick', 'W2 · A. Trescothick', 'B. Trescothick']);
  });
});


describe('a short bench with a free reserve', () => {
  it('still shows nine pitch tiles and the summary when the saved bench is topped up on open', () => {
    const s = getState();
    const starters = s.lineup.starters.filter((id): id is string => id !== null);
    const benchKeep = s.lineup.bench[0]!;
    expect(s.squad.some((p) => !starters.includes(p.id) && p.id !== benchKeep)).toBe(true);
    setState({ lineup: { ...s.lineup, bench: [benchKeep] } });
    openLineupScreen();
    const body = document.body as unknown as StubNode;
    for (let slot = 0; slot < 9; slot++) {
      expect(body.querySelector(`[data-spot="s${slot}"]`), `starter tile s${slot}`).not.toBeNull();
    }
    const summary = body.querySelector('.nrl-lineup-summary');
    expect(summary).not.toBeNull();
    expect(summary!.textContent).toMatch(/9\/9 picked/);
    expect(summary!.textContent).toMatch(/fit/);
  });
});

describe('Fit by kickoff', () => {
  it('tags and counts a returning starter, keeps him in Auto pick and previews no fill', () => {
    const s = getState();
    const id = s.lineup.starters[0]!;
    setState({ facilities: [], squad: s.squad.map(p => p.id === id ? { ...p, injuredWeeks: 1 } : p) });
    openLineupScreen();
    const body = document.body as unknown as StubNode;
    const card = body.querySelector('[data-spot="s0"]')!;
    expect(card.textContent).toContain('Fit by kickoff');
    expect(card.attrs['data-out']).toBeUndefined();
    const summary = body.querySelector('.nrl-squad-summary-copy')!;
    expect(summary.textContent).toContain(`${s.squad.length}/${s.squad.length} fit`);
    expect(summary.textContent).not.toContain('on the day');
    body.querySelector('[data-auto-pick]')!.click();
    expect(getState().lineup.starters).toContain(id);
    expect(getState().squad.find(p => p.id === id)?.injuredWeeks).toBe(1);
  });

  it('allows a returning player in the swap list but keeps a longer injury out', () => {
    const s = getState();
    const [, back, out] = s.lineup.starters;
    setState({ facilities: [], squad: s.squad.map(p => ({ ...p, injuredWeeks: p.id === back ? 1 : p.id === out ? 2 : 0 })) });
    openLineupScreen();
    const body = document.body as unknown as StubNode;
    body.querySelector('[data-swap-start]')!.click();
    body.querySelector('[data-spot="s0"]')!.click();
    const row = body.querySelector(`[data-player="${back}"]`)!;
    expect(row.textContent).toContain('Fit by kickoff');
    expect(body.querySelector(`[data-player="${out}"]`)!.textContent).toContain('Out 2w');
    row.click();
    expect(getState().lineup.starters[0]).toBe(back);
  });
});
