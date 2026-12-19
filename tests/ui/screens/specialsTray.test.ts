// tests/ui/screens/specialsTray.test.ts — specials on the match screen (specials.md,
// slice 1, #1580): the coach tray's one Specials row (after the penalty pair when a
// man can go, after everything when nobody can), inside the five-row, six-button cap;
// its tiles (face, surname, the move or why not, "next play" once called); the COACH
// tag's verdict; and the card's pure parts (which edge, what it says). Built on the stub DOM.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubDocument, type StubNode } from '../stubDom';
import { TRAY_MAX_BUTTONS, TRAY_MAX_ROWS, coachBadge, specialCaption, trayRowEls, trayRows, type TrayButton } from '../../../src/ui/screens/matchOverlay';
import type { CoachCall } from '../../../src/match/league/calls';
import { callResultText } from '../../../src/match/league/calls';
import { SPECIAL_CARD_SHARE, specialCardEdge, specialCardView, specialFired, specialOfEvent, type SpecialCardFacts } from '../../../src/match/view/specialCard';
import { SPECIALS_CATALOGUE } from '../../../src/data/specials';

const on = (...calls: CoachCall[]): TrayButton[] => calls.map((call) => ({ call, why: null }));
const special = (slot: number, why: string | null, pending = false): TrayButton => ({
  call: 'special', why,
  special: { id: 'posts-charge', slot, name: slot === 7 ? 'Sione Taufa' : 'Mick Roberts', portrait: '', level: 2, pending },
});
const tiles = (els: HTMLElement[]): StubNode[] => (els as unknown as StubNode[]).flatMap((e) => [e, ...e.all()]).filter((n) => n.tagName === 'BUTTON');

beforeEach(() => stubDocument());
afterEach(() => vi.unstubAllGlobals());

describe('the Specials row in the coach tray', () => {
  it('a usable special takes one row, after the penalty pair and before the next play', () => {
    const rows = trayRows([...on('take-two', 'tap-go', 'hit-up', 'offload'), special(7, null)], true);
    expect(rows.map((r) => r.id)).toEqual(['penalty', 'special', 'hit-up', 'offload']);
    expect(rows.find((r) => r.id === 'special')!.buttons).toHaveLength(1);
  });

  it('greyed when nobody can go, it ranks last and only fills spare room', () => {
    const rows = trayRows([...on('hit-up'), special(7, 'tackles 1–4')], true);
    expect(rows.map((r) => r.id)).toEqual(['special-off', 'hit-up']);
    // A full tray: the greyed row gives way to every usable call.
    const full = trayRows([...on('hit-up', 'shift-left', 'shift-right', 'offload', 'bomb', 'kick-early'), special(7, 'not near the posts')], true);
    expect(full.some((r) => r.id === 'special-off')).toBe(false);
  });

  it('keeps the cap: five rows, six buttons, whatever the specials', () => {
    const rows = trayRows([...on('take-two', 'tap-go', 'hit-up', 'shift-left', 'shift-right', 'offload', 'bomb', 'grubber'), special(7, null), special(8, 'used')], true);
    expect(rows.length).toBeLessThanOrEqual(TRAY_MAX_ROWS);
    expect(rows.reduce((n, r) => n + r.buttons.length, 0)).toBeLessThanOrEqual(TRAY_MAX_BUTTONS);
    expect(rows.find((r) => r.id === 'special')!.buttons).toHaveLength(2);
  });

  it('no row without the ball: specials are an attacking call', () => {
    expect(trayRows([...on('rush'), special(7, null)], false).map((r) => r.id)).toEqual(['rush']);
  });

  it('Line him up is a defending special: its row shows without the ball, not with it (#1582)', () => {
    const lineUp: TrayButton = { call: 'special', why: null, special: { id: 'line-him-up', slot: 6, name: 'Mo Kali', portrait: '', level: 2, pending: false } };
    expect(trayRows([...on('rush'), lineUp], false).map((r) => r.id)).toEqual(['special', 'rush']);
    expect(trayRows([...on('hit-up'), lineUp], true).map((r) => r.id)).toEqual(['hit-up']);
    expect(callResultText({ side: 'home', call: 'special', special: 'line-him-up', paid: true, metres: 0, how: 'big-hit' })).toBe('Line him up: big hit!');
    expect(callResultText({ side: 'home', call: 'special', special: 'big-one', paid: true, metres: 0, how: 'touch' })).toBe('The big one: touch in their 20');
  });

  it('tiles carry the man, the move or why not, and a tap calls his special', () => {
    const taps: (string | undefined)[] = [];
    const rows = trayRows([special(7, null), special(8, 'used')], true);
    const els = tiles(trayRowEls(rows, (call, b) => taps.push(`${call}:${b?.special?.slot}`), () => {}));
    expect(els.map((b) => b.getAttribute('data-slot'))).toEqual(['7', '8']);
    expect(els[0]!.getAttribute('data-special')).toBe('posts-charge');
    expect(els[0]!.textContent).toContain('Taufa');
    expect(els[0]!.textContent).toContain('Posts charge');
    expect(els[1]!.textContent).toContain('used');
    expect((els[1] as unknown as HTMLButtonElement).disabled).toBe(true);
    els[0]!.click();
    expect(taps).toEqual(['special:7']);
  });

  it('a called special reads "next play" until it runs', () => {
    expect(specialCaption(special(7, null, true).special!, null)).toBe('next play');
    expect(specialCaption(special(7, null).special!, null)).toBe('Posts charge');
  });

  it('the COACH tag names the special called, and its verdict reads "Posts charge: held up"', () => {
    const badge = coachBadge(1, true, null, { special: 'posts-charge' });
    expect(badge).toEqual({ text: 'Posts charge', state: 'made' });
    expect(callResultText({ side: 'home', call: 'special', special: 'posts-charge', paid: false, metres: 0, how: 'held' })).toBe('Posts charge: held up');
    expect(callResultText({ side: 'home', call: 'special', special: 'posts-charge', paid: true, metres: 0, how: 'try' })).toBe('Posts charge: try!');
  });
});

describe('the special card', () => {
  const facts = (over: Partial<SpecialCardFacts> = {}): SpecialCardFacts => ({
    id: 'posts-charge', mine: true, byCoach: true, name: 'Sione Taufa', level: 2, colors: ['#123456', '#abcdef'], pick: 0, ...over,
  });

  it('the coach\'s side enters from the left and a rival from the right, unless the ball is there', () => {
    expect(specialCardEdge(true, 0.7)).toBe('left');
    expect(specialCardEdge(false, 0.3)).toBe('right');
    expect(specialCardEdge(true, SPECIAL_CARD_SHARE / 2)).toBe('right');
    expect(specialCardEdge(false, 1 - SPECIAL_CARD_SHARE / 2)).toBe('left');
  });

  it('says who called it, the move and his level, and one of Mick\'s lines', () => {
    const coach = specialCardView(facts(), 0.5);
    expect(coach.kicker).toBe('Coach’s call');
    expect(coach.name).toBe('Taufa');
    expect(coach.move).toBe('Posts charge · Wrecking Ball II · Rare');
    expect(coach.tier).toBe('rare');
    const lines = SPECIALS_CATALOGUE[0]!.lines.card.map((l) => l.replace('{player}', 'Taufa'));
    expect(lines).toContain(coach.line);
    const himself = specialCardView(facts({ byCoach: false, mine: false, colors: ['#ff0000', '#000000'] }), 0.5);
    expect(himself.kicker).toBe('Taufa calls it himself');
    expect(himself.edge).toBe('right');
    expect(himself.colors).toEqual(['#ff0000', '#000000']);
  });

  it('names his tier and frames him in it: Rare for II, Gold for III (specials.md, Tiers)', () => {
    const gold = specialCardView(facts({ id: 'flat-chat', level: 3, mine: false }), 0.5);
    expect(gold.move).toBe('Flat chat · Jets III · Gold');
    expect(gold.tier).toBe('gold');
  });

  it('reads the special off the event detail', () => {
    expect(specialOfEvent('posts-charge')).toEqual({ id: 'posts-charge', byCoach: false });
    expect(specialOfEvent('posts-charge:coach')).toEqual({ id: 'posts-charge', byCoach: true });
    expect(specialOfEvent(undefined)).toBeNull();
    expect(specialOfEvent('flat-chat:coach')).toEqual({ id: 'flat-chat', byCoach: true });
    expect(specialOfEvent('nope')).toBeNull();
    // The card shows for Posts charge's launch and for a special with no script (Flat chat), nothing else.
    expect(specialFired({ kind: 'special', detail: 'flat-chat' })).toEqual({ id: 'flat-chat', byCoach: false });
    expect(specialFired({ kind: 'signature-play', detail: 'posts-charge:coach' })).toEqual({ id: 'posts-charge', byCoach: true });
    expect(specialFired({ kind: 'special-success', detail: 'flat-chat' })).toBeNull();
  });
});
