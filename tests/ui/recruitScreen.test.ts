import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pickRole, StubNode, stubDocument } from './stubDom';
import { createNewGame, getState, loadState, setState, type Player, type Position } from '../../src/core/state';
import { bus } from '../../src/core/events';
import { RECRUIT_VIEW_KEY } from '../../src/core/storageKeys';
import { SQUAD_CAP } from '../../src/config';
import { POSITION_GROUPS, overallRating, playerCardTier } from '../../src/data/player';
import { commitment, publishedCap, salaryDemand } from '../../src/systems/cap';
import { signingFee } from '../../src/systems/freeagency';
import { LINEUP_SLOTS } from '../../src/systems/lineup';
import { prepareLeagueCareer } from '../../src/systems/leagueCareerSetup';
import { acceptLeagueEntry, previewLeagueEntry } from '../../src/systems/leagueEntry';
import { commitUndo, currentOffer, undoNow } from '../../src/systems/undo';
import { animateCardUi, cardMotionAvailable, cardSnapshot, takeCardMotion } from '../../src/ui/cardMotion';
import { fmtMoney } from '../../src/ui/hud';
import { effectLines, sideNeeds, signingEffect } from '../../src/systems/recruitNeeds';
import { needsText } from '../../src/ui/recruitNeedsView';
import { fitBarText, recruitPools } from '../../src/ui/recruitShortlist';
import { ensureLineupStyles } from '../../src/ui/screens/lineup';
import { openRecruitScreen, recruitMoreText, recruitRefusal } from '../../src/ui/screens/recruit';

const slot = vi.hoisted(() => ({ screen: null as unknown, close: null as (() => void) | null }));
vi.mock('../../src/ui/dom', async (original) => ({
  ...await original<typeof import('../../src/ui/dom')>(),
  ensureStyles: () => {},
  openScreen: (screen: StubNode, close: () => void) => {
    slot.close?.();
    document.body.append(screen as unknown as HTMLElement);
    slot.screen = screen;
    slot.close = () => { screen.remove(); close(); };
  },
}));
vi.mock('../../src/ui/cardMotion', async (original) => ({
  ...await original<typeof import('../../src/ui/cardMotion')>(),
  animateCardUi: vi.fn(),
  cardMotionAvailable: vi.fn(() => false),
  cardSnapshot: vi.fn(),
  takeCardMotion: vi.fn(),
}));
const screen = () => slot.screen as StubNode;
const rows = () => screen().querySelectorAll('[data-row-player]');
const position = (id: string) => screen().querySelector(`[data-recruit-group="${id}"]`)!;
const which = (id: 'upgrades' | 'canSign' | 'all') => screen().querySelector(`[data-recruit-which="${id}"]`)!;
const action = (row: StubNode) => row.all().find((n) => n.className.includes('nrl-row-action'))!;
const layout = (id: 'cards' | 'list') => screen().querySelector(`[data-recruit-layout="${id}"]`)!;
const cards = () => screen().querySelectorAll('[data-recruit-card]');
const cardIds = () => cards().map((c) => c.attrs['data-recruit-card']);
const rowIds = () => rows().map((r) => r.attrs['data-row-player']);
const cardBar = () => screen().querySelector('.nrl-recruit-signbar')!;
const cardSign = () => cardBar().querySelector('.nrl-recruit-sign')!;
const sortLabel = () => screen().querySelector('[data-sort-menu]')!.textContent;
const ids = (ps: readonly Player[]) => ps.map((p) => p.id);
const store = new Map<string, string>();

async function installLeagueCareer(): Promise<void> {
  const s = await prepareLeagueCareer({ clubName: 'Test Club', seed: 1 });
  const preview = previewLeagueEntry(s, s.competitions!.world!.profile.startingDivisionId);
  if (!preview.ok) throw new Error(preview.message);
  const accepted = acceptLeagueEntry(s, preview.preview);
  if (!accepted.ok) throw new Error(accepted.message);
  setState(accepted.state);
}

/** Everyone discovered, and just enough in the bank for the cheapest upgrade: the three lists then differ. */
function tightBank(): void {
  const s = getState();
  setState({ playerPopulation: { ...s.playerPopulation, shortlistIds: s.freeAgents.map((p) => p.id) }, money: 1e9 });
  const fees = recruitPools(getState()).upgrades.map((p) => signingFee(getState(), p));
  setState({ money: Math.min(...fees) });
}

beforeEach(() => {
  bus.clear(); commitUndo(); stubDocument(); createNewGame('Test Club', 1);
  Object.assign(document, { createElementNS: (_namespace: string, tag: string) => new StubNode(tag) });
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); } });
  // The real DOM supplies an event to both the action and stop-propagation listeners.
  const add = StubNode.prototype.addEventListener;
  vi.spyOn(StubNode.prototype, 'addEventListener').mockImplementation(function (this: StubNode, event, fn) {
    add.call(this, event, () => (fn as (e: unknown) => void)({ target: this, stopPropagation() {} }));
  });
});
afterEach(() => {
  slot.close?.(); slot.close = null;
  vi.resetAllMocks(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers();
});

describe('player table styles', () => {
  const rowRule = /\.nrl-row-who\s*\{/;
  const recruitRule = /\.nrl-recruit-head\s*\{/;
  const stylesWith = (rule: RegExp) => Array.from(document.head.children)
    .filter((style) => rule.test(style.textContent ?? ''));

  it('installs the shared table once before Lineup, then adds Recruit in the original cascade order', () => {
    ensureLineupStyles();
    const [shared] = stylesWith(rowRule);
    const [lineup] = stylesWith(/\.nrl-lineup-body\s*\{/);
    expect(shared).toBeDefined();
    expect(lineup).toBeDefined();
    expect(stylesWith(recruitRule)).toHaveLength(0);

    openRecruitScreen();
    openRecruitScreen();
    ensureLineupStyles();

    expect(stylesWith(rowRule)).toEqual([shared]);
    expect(stylesWith(/\.nrl-pop\s*\{/)).toEqual([shared]);
    const recruit = stylesWith(recruitRule);
    expect(recruit).toHaveLength(1);
    const styles = Array.from(document.head.children);
    expect(styles.indexOf(shared!)).toBeLessThan(styles.indexOf(recruit[0]!));
    expect(styles.indexOf(recruit[0]!)).toBeLessThan(styles.indexOf(lineup!));
  });
});

describe('Recruit opens on Cards, in Upgrades, with the two-row header', () => {
  it('shows the gauges and the counts, and no run-on summary line', () => {
    tightBank();
    openRecruitScreen();
    const s = getState();
    const pools = recruitPools(s);
    expect(layout('cards').attrs['aria-pressed']).toBe('true');
    expect(which('upgrades').attrs['aria-pressed']).toBe('true');
    expect(screen().querySelectorAll('.nrl-recruit-row')).toHaveLength(2);
    expect(screen().querySelector('.nrl-recruit-sub')).toBeNull();
    expect(screen().querySelector('.nrl-screen-sub')).toBeNull();
    expect(screen().words()).not.toMatch(/\bbank\b/i);
    expect(which('upgrades').textContent).toBe(`Upgrades${pools.upgrades.length}`);
    expect(which('canSign').textContent).toBe(`Can sign${pools.canSign.length}`);
    expect(which('all').textContent).toBe(`All${pools.all.length}`);
    expect(pools.upgrades.length).toBeGreaterThan(0);
    expect(pools.canSign.length).toBeLessThan(pools.all.length);
    // Cap room, with a bar, and its facts in the title; the squad as 10/30.
    const room = Math.max(0, publishedCap(s.capAccount) - commitment(s.squad, s.season));
    const cap = screen().querySelector('[data-recruit-cap]')!;
    expect(cap.querySelector('.nrl-num')!.textContent).toBe(fmtMoney(room));
    expect(cap.attrs.title).toContain(`Cap room ${fmtMoney(room)} this season`);
    const squad = screen().querySelector('[data-recruit-squad]')!;
    expect(squad.querySelector('.nrl-num')!.textContent).toBe(`${s.squad.length}/${SQUAD_CAP}`);
    expect(squad.attrs.title).toBe(`Squad ${s.squad.length} of ${SQUAD_CAP}.`);
    expect(screen().querySelector('[data-recruit-discovery]')!.textContent).toBe('next discovery in 4 weeks');
    expect(sortLabel()).toBe('Sort: Gain ▾');
    expect(cardIds()).toEqual(ids(pools.upgrades));
    expect(screen().querySelectorAll('[data-coach-pick]')).toHaveLength(1);
    const pick = cards()[0]!;
    expect(pick.querySelector('.nrl-cardpart-band')?.querySelector('[data-coach-pick]')?.textContent).toBe("Coach's pick");
    expect(pick.querySelector('.nrl-cardpart-art')?.querySelector('.nrl-cardpart-chip')).toBeNull();
    expect(pick.attrs['aria-description']).toContain("Coach's pick");
  });

  it('turns the cap room amber under a quarter of the cap', () => {
    openRecruitScreen();
    const cap = () => screen().querySelector('[data-recruit-cap]')!;
    expect('data-tight' in cap().attrs).toBe(false);
    const s = getState();
    const limit = publishedCap(s.capAccount);
    setState({ squad: s.squad.map((p, i) => i === 0 ? { ...p, deal: { salary: limit - commitment(s.squad, s.season) + (p.deal?.salary ?? 0) - limit / 5, startSeason: 1, endSeason: 3 } } : p) });
    expect('data-tight' in cap().attrs).toBe(true);
  });
});

describe('Upgrades, Can sign and All', () => {
  it('each lists the right players; Gain sorts Upgrades and Can sign, OVR sorts All; the position filter holds', () => {
    tightBank();
    openRecruitScreen();
    const pools = recruitPools(getState());
    which('canSign').click();
    expect(cardIds()).toEqual(ids(pools.canSign));
    expect(sortLabel()).toBe('Sort: Gain ▾');
    which('all').click();
    expect(sortLabel()).toBe('Sort: OVR ▾');
    expect(cardIds()).toEqual(ids([...pools.all].sort((a, b) => overallRating(b) - overallRating(a))));
    position('forwards').click();
    const forwards = (ps: readonly Player[]) => ps.filter((p) => POSITION_GROUPS[p.position] === 'forwards');
    expect(which('all').textContent).toBe(`All${forwards(pools.all).length}`);
    expect(which('upgrades').textContent).toBe(`Upgrades${forwards(pools.upgrades).length}`);
    expect(new Set(cardIds())).toEqual(new Set(ids(forwards(pools.all))));
    which('upgrades').click();
    expect(position('forwards').attrs['aria-pressed']).toBe('true');
    expect(sortLabel()).toBe('Sort: Gain ▾');
    // The Shortlist and its switch are gone.
    expect(screen().querySelector('[data-recruit-pool-switch]')).toBeNull();
    expect(screen().words()).not.toMatch(/shortlist/i);
  });

  it('ends Upgrades with a dashed tile that counts the rest and switches to them', () => {
    tightBank();
    openRecruitScreen();
    const pools = recruitPools(getState());
    const tile = () => screen().querySelector('[data-recruit-more]')!;
    const more = pools.canSign.length - pools.upgrades.length;
    const reach = pools.all.length - pools.canSign.length;
    const last = screen().querySelector('.nrl-recruit-card-grid')!.children.slice(-1)[0]!;
    expect(last).toBe(tile());
    expect(tile().words()).toContain(`${reach} out of reach in All`);
    if (more > 0) {
      expect(tile().words()).toContain(`${more} more can sign`);
      tile().querySelector('[data-recruit-more-to="canSign"]')!.click();
      expect(which('canSign').attrs['aria-pressed']).toBe('true');
      which('upgrades').click();
    }
    tile().querySelector('[data-recruit-more-to="all"]')!.click();
    expect(which('all').attrs['aria-pressed']).toBe('true');
    expect(screen().querySelector('[data-recruit-more]')).toBeNull();
    expect(recruitMoreText(6, 13)).toEqual({ canSign: '6 more can sign', all: '13 out of reach in All' });
    expect(recruitMoreText(0, 0)).toEqual({ canSign: null, all: null });
  });

  it('says when there are no upgrades to sign', () => {
    setState({ money: 0 });
    openRecruitScreen();
    expect(screen().querySelector('.nrl-screen-empty')!.textContent).toBe('No upgrades you can sign today. Can sign has depth and young ones.');
    expect(which('upgrades').textContent).toBe('Upgrades0');
  });
});

describe('the card', () => {
  it('shows a fit line from the player’s real place in your best side, a labelled fee and wage, and no headline trait', () => {
    tightBank();
    openRecruitScreen();
    which('all').click();
    const pools = recruitPools(getState());
    expect(cards()).toHaveLength(pools.all.length);
    for (const card of cards()) {
      const p = getState().freeAgents.find((x) => x.id === card.attrs['data-recruit-card'])!;
      const fit = card.querySelector('.nrl-recruit-fit')!;
      expect(fit.textContent).toBe(pools.fits.get(p.id)!.text);
      expect(fit.attrs['data-fit']).toBe(pools.fits.get(p.id)!.kind);
      expect(card.querySelector('.nrl-cardpart-promise')!.textContent).toBe('Fee');
      expect(card.words()).toMatch(/Wage \$[\d.]+k\/season/);
      expect(card.querySelector('.nrl-cardpart-effect')).toBeNull();
      expect(card.attrs['data-tier']).toBe(playerCardTier(overallRating(p)).tier);
    }
  });

  it('out of reach in All says how far off he is', () => {
    tightBank();
    openRecruitScreen();
    which('all').click();
    const s = getState();
    const out = s.freeAgents.filter((p) => !recruitPools(s).canSign.includes(p) && signingFee(s, p) > s.money);
    expect(out.length).toBeGreaterThan(0);
    for (const p of out) {
      const card = cards().find((c) => c.attrs['data-recruit-card'] === p.id)!;
      expect(card.attrs['data-state']).toBe('refused');
      expect(card.querySelector('.nrl-cardpart-reason')!.textContent).toMatch(/^NEED \$[\d.]+k?$/);
    }
    setState({ squad: [...getState().squad, ...Array.from({ length: SQUAD_CAP - getState().squad.length }, (_, i) => ({ ...getState().squad[0]!, id: `fill-${i}` }))] });
    expect(cards().every((c) => c.querySelector('.nrl-cardpart-reason')?.textContent === 'SQUAD FULL')).toBe(true);
  });

  it('writes how far: over the cap by how much, short of cash and how many weeks when income can tell', () => {
    expect(recruitRefusal({ full: true, capShort: 1, cashShort: 1, income: 1 })).toEqual({ short: 'SQUAD FULL', long: 'SQUAD FULL' });
    expect(recruitRefusal({ full: false, capShort: 500, cashShort: 0, income: 0 })).toEqual({ short: 'OVER CAP', long: 'OVER CAP · $500 short of room' });
    expect(recruitRefusal({ full: false, capShort: 0, cashShort: 3_720, income: 2_000 })).toEqual({ short: 'NEED $3.8k', long: 'NEED $3.8k · about 2 weeks away' });
    expect(recruitRefusal({ full: false, capShort: 0, cashShort: 1_500, income: 2_000 })!.long).toBe('NEED $1.5k · about 1 week away');
    expect(recruitRefusal({ full: false, capShort: 0, cashShort: 3_720, income: 0 })).toEqual({ short: 'NEED $3.8k', long: 'NEED $3.8k' });
    expect(recruitRefusal({ full: false, capShort: -1, cashShort: 0, income: 0 })).toBeNull();
  });
});

describe('the sign bar', () => {
  it('spells out the fee from cash, the wage on the cap and the room after, who he starts ahead of; signs and undoes', () => {
    setState({ facilities: [...getState().facilities, { id: 'scouts-office', defId: 'scoutOffice', level: 1, x: 0, y: 0 }] });
    openRecruitScreen();
    const before = getState();
    const pools = recruitPools(before);
    const pick = pools.pickId!;
    const player = before.freeAgents.find((p) => p.id === pick)!;
    const fee = signingFee(before, player);
    const wage = salaryDemand(player);
    const card = cards().find((c) => c.attrs['data-recruit-card'] === pick)!;
    expect(cardBar().hidden).toBe(true);
    card.click();
    expect(card.attrs['aria-pressed']).toBe('true');
    expect(cardBar().hidden).toBe(false);
    expect(cardBar().textContent).toMatch(new RegExp(`^${player.name} · `));
    expect(cardBar().querySelector('[data-signbar-fit]')!.textContent).toBe(fitBarText(pools.fits.get(pick)!));
    expect(cardBar().querySelector('[data-signbar-fit]')!.textContent).toMatch(/^Starts ahead of \S+: \d+ vs \d+ at /);
    const feeBox = cardBar().querySelector('[data-signbar-fee]')!;
    expect(feeBox.textContent).toBe(`Fee · from cash${fmtMoney(fee)}Scout Office −10%`);
    const room = publishedCap(before.capAccount) - commitment(before.squad, before.season) - wage;
    expect(cardBar().querySelector('[data-signbar-wage]')!.textContent).toBe(`Wage · on the cap${fmtMoney(wage)}cap room after ${fmtMoney(room)}`);
    expect(cardBar().querySelector('.nrl-btn-outline')!.textContent).toBe('Player page');
    expect(cardSign().textContent).toBe('Sign ▸');
    cardSign().click();
    pickRole();
    expect(getState().money).toBe(before.money - fee);
    expect(getState().squad.some((p) => p.id === pick)).toBe(true);
    expect(cardBar().hidden).toBe(true);
    expect(cardIds()).not.toContain(pick);
    expect(currentOffer()?.kind).toBe('sign');
    expect(takeCardMotion).not.toHaveBeenCalled();
    expect(undoNow()).toBe(true);
    expect(getState().money).toBe(before.money);
    expect(cardIds()).toContain(pick);
    expect(which('upgrades').textContent).toBe(`Upgrades${pools.upgrades.length}`);
  });

  it('a second tap on the picked card gives the dock back', () => {
    openRecruitScreen();
    const card = cards()[0]!;
    card.click();
    expect(cardBar().hidden).toBe(false);
    card.click();
    expect(cardBar().hidden).toBe(true);
    expect(card.attrs['aria-pressed']).toBe('false');
  });

  it('keeps a refused card selectable and recomputes its Sign action when cash changes', () => {
    const money = getState().money;
    openRecruitScreen();
    which('all').click();
    const id = cardIds()[0]!;
    setState({ money: 0 });
    const card = cards().find((c) => c.attrs['data-recruit-card'] === id)!;
    expect(card.attrs['aria-disabled']).toBe('true');
    const refusal = card.querySelector('.nrl-cardpart-reason')!.textContent;
    expect(refusal).toMatch(/^NEED \$/);
    card.click();
    expect(card.attrs['aria-pressed']).toBe('true');
    expect(cardSign().disabled).toBe(true);
    expect(cardSign().textContent).toBe(refusal);
    setState({ money });
    expect(cardSign().disabled).toBe(false);
    expect(cardSign().textContent).toBe('Sign ▸');
    expect(cards().find((c) => c.attrs['data-recruit-card'] === id)?.attrs['aria-pressed']).toBe('true');
  });
});

describe('signing with Cards motion available', () => {
  function motion(reduced: boolean): void {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '1' }));
    vi.mocked(cardMotionAvailable).mockReturnValue(true);
    vi.mocked(cardSnapshot).mockImplementation((node) => node ? {
      node: document.createElement(node.tagName),
      box: { left: 10, top: 20, width: 120, height: 150 } as DOMRect,
    } : undefined);
    vi.mocked(animateCardUi).mockReturnValue({ cancel: vi.fn(), finished: Promise.resolve() } as unknown as Animation);
    vi.mocked(takeCardMotion).mockReturnValue(1000);
  }

  it.each([false, true])('signs on the tap, exactly once (reduced motion %s)', (reduced) => {
    motion(reduced);
    openRecruitScreen();
    const before = getState();
    const id = cardIds()[0]!;
    const fee = signingFee(before, before.freeAgents.find((p) => p.id === id)!);
    const grid = screen().querySelector('.nrl-recruit-card-grid')!;
    const renders = vi.spyOn(grid, 'replaceChildren');
    const movement = vi.fn();
    const notify = vi.fn();
    bus.on('money:changed', movement);
    bus.on('ui:notify', notify);
    cards()[0]!.click();
    const sign = cardSign();
    sign.click();
    pickRole();
    expect(getState().money).toBe(before.money - fee);
    expect(getState().squad.map((p) => p.id)).toContain(id);
    expect(cardIds()).not.toContain(id);
    expect(currentOffer()?.kind).toBe('sign');
    expect(renders).toHaveBeenCalledTimes(1);
    expect(takeCardMotion).toHaveBeenCalledTimes(1);
    expect(vi.mocked(animateCardUi).mock.calls.some(([, name]) => name === 'recruit-sign-press')).toBe(!reduced);
    sign.click();
    vi.runAllTimers();
    expect(movement).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('revalidates an otherwise live Sign button against the current cash', () => {
    motion(false);
    openRecruitScreen();
    const before = getState();
    cards()[0]!.click();
    const sign = cardSign();
    // Change live cash without rendering so the revalidated command sees a stale quote.
    const money = before.money;
    before.money = 0;
    const notify = vi.fn();
    bus.on('ui:notify', notify);
    try {
      sign.click();
      pickRole();
      expect(getState().squad).toBe(before.squad);
      expect(currentOffer()).toBeNull();
      expect(takeCardMotion).not.toHaveBeenCalled();
      expect(notify).toHaveBeenCalledTimes(1);
      expect(notify).toHaveBeenCalledWith(expect.objectContaining({ kind: 'info', text: expect.stringMatching(/Not enough cash/) }));
    } finally {
      before.money = money;
    }
  });

  it('restores the card and clears its gap when Undo is tapped before the landing', () => {
    motion(false);
    openRecruitScreen();
    const before = getState();
    const id = cardIds()[0]!;
    cards()[0]!.click();
    cardSign().click();
    pickRole();
    const signal = vi.mocked(takeCardMotion).mock.calls[0]?.[3]?.signal;
    expect(screen().querySelector('.nrl-recruit-gap')).not.toBeNull();
    expect(document.body.querySelector('.nrl-card-motion-layer')).not.toBeNull();
    expect(undoNow()).toBe(true);
    expect(signal?.aborted).toBe(true);
    expect(screen().querySelector('.nrl-recruit-gap')).toBeNull();
    expect(document.body.querySelector('.nrl-card-motion-layer')).toBeNull();
    expect(cardIds()).toContain(id);
    expect(getState().money).toBe(before.money);
    const grid = screen().querySelector('.nrl-recruit-card-grid')!;
    const renders = vi.spyOn(grid, 'replaceChildren');
    vi.runAllTimers();
    expect(renders).not.toHaveBeenCalled();
  });

  it('can sign another card immediately and cancels only the earlier signing motion', () => {
    motion(false);
    const spare = getState().squad[getState().squad.length - 1]!; // room for two
    setState({ squad: getState().squad.filter((p) => p !== spare), money: 1e9 });
    openRecruitScreen();
    which('canSign').click();
    const before = getState();
    const first = cardIds()[0]!;
    cards()[0]!.click();
    cardSign().click();
    pickRole();
    const second = cardIds()[0]!;
    cards()[0]!.click();
    cardSign().click();
    pickRole();
    expect(getState().squad.map((p) => p.id)).toEqual(expect.arrayContaining([first, second]));
    expect(getState().squad).toHaveLength(before.squad.length + 2);
    expect(takeCardMotion).toHaveBeenCalledTimes(2);
    const [oldSignal, newSignal] = vi.mocked(takeCardMotion).mock.calls.map(([, , , options]) => options?.signal);
    expect(oldSignal?.aborted).toBe(true);
    expect(newSignal?.aborted).toBe(false);
    expect(screen().querySelectorAll('.nrl-recruit-gap')).toHaveLength(1);
    vi.runAllTimers();
    expect(screen().querySelector('.nrl-recruit-gap')).toBeNull();
  });

  it('clears its motion when leaving Recruit without reversing the signing', () => {
    motion(false);
    openRecruitScreen();
    const before = getState();
    const id = cardIds()[0]!;
    cards()[0]!.click();
    cardSign().click();
    pickRole();
    const signal = vi.mocked(takeCardMotion).mock.calls[0]?.[3]?.signal;
    slot.close?.();
    slot.close = null;
    expect(signal?.aborted).toBe(true);
    vi.runAllTimers();
    expect(getState().squad.map((p) => p.id)).toContain(id);
    expect(getState().squad).toHaveLength(before.squad.length + 1);
    expect(currentOffer()?.kind).toBe('sign');
  });

  it('ignores detached Sign buttons when a new player is selected or the screen is replaced', () => {
    motion(false);
    openRecruitScreen();
    const before = getState();
    const notify = vi.fn();
    bus.on('ui:notify', notify);
    cards()[0]!.click();
    const stale = cardSign();
    cards()[1]!.click();
    stale.click();
    vi.runAllTimers();
    expect(getState().money).toBe(before.money);
    expect(notify).not.toHaveBeenCalled();
    const closed = cardSign();
    openRecruitScreen();
    closed.click();
    vi.runAllTimers();
    expect(getState().money).toBe(before.money);
    expect(notify).not.toHaveBeenCalled();
  });

  it('leaves a replacement career untouched during the old signing animation', () => {
    motion(false);
    openRecruitScreen();
    const before = getState();
    const id = cardIds()[0]!;
    cards()[0]!.click();
    const sign = cardSign();
    sign.click();
    pickRole();
    const signal = vi.mocked(takeCardMotion).mock.calls[0]?.[3]?.signal;
    expect(getState().squad.map((p) => p.id)).toContain(id);
    const replacement = { ...before, clubName: 'Replacement' };
    loadState(replacement);
    expect(signal?.aborted).toBe(true);
    const notify = vi.fn();
    bus.on('ui:notify', notify);
    sign.click();
    vi.runAllTimers();
    expect(getState()).toBe(replacement);
    expect(cardIds()).toContain(id);
    expect(screen().querySelector('.nrl-recruit-gap')).toBeNull();
    expect(notify).not.toHaveBeenCalled();
  });
});

describe('List', () => {
  it('keeps original-gain ordering in both Cards and List on a tie', () => {
    const player = (id: string, position: Position, rating: number): Player => ({
      ...getState().squad[0]!, id, name: `Joe ${id}`, position, age: 25, wage: 100,
      junior: false, injuredWeeks: 0, suspendedWeeks: 0, traits: [], ceilings: {},
      deal: { salary: 1_000, startSeason: 1, endSeason: 1 },
      stats: { speed: rating, strength: rating, stamina: rating, handling: rating, shooting: rating, hoopsIQ: rating },
    });
    const s = getState();
    const agents = [player('b-forward', 'SF', 65), player('a-guard', 'SG', 65)];
    const squad = LINEUP_SLOTS.map((pos, i) => player(`s${i}`, pos, i === 1 || i === 2 ? 35 : 50));
    const cover = player('bench-centre', 'C', 44);
    squad.push(cover);
    const lineup = { ...s.lineup, starters: LINEUP_SLOTS.map((_, i) => `s${i}`), bench: [cover.id] };
    setState({ squad, lineup, freeAgents: agents,
      playerPopulation: { ...s.playerPopulation, shortlistIds: agents.map((p) => p.id) }, money: 1e9 });

    expect(signingFee(getState(), agents[0]!)).toBe(signingFee(getState(), agents[1]!));
    expect(recruitPools(getState()).pickId).toBe('a-guard');
    openRecruitScreen();
    expect(cardIds()).toEqual(['a-guard', 'b-forward']);
    layout('list').click();
    expect(rowIds()).toEqual(['a-guard', 'b-forward']);
  });

  it('Cards is the default, a coach who picked List keeps it, and both show the same players', () => {
    store.set(RECRUIT_VIEW_KEY, 'unknown');
    openRecruitScreen();
    expect(layout('cards').attrs['aria-pressed']).toBe('true');
    which('all').click();
    position('guards').click();
    const shown = cardIds();
    layout('list').click();
    expect(store.get(RECRUIT_VIEW_KEY)).toBe('list');
    expect(rowIds()).toEqual(shown);
    expect(cards()).toHaveLength(0);
    openRecruitScreen();
    expect(layout('list').attrs['aria-pressed']).toBe('true');
    expect(which('upgrades').attrs['aria-pressed']).toBe('true');
    expect(rowIds()).toEqual(ids(recruitPools(getState()).upgrades));
  });

  it('keeps its rows with the fit line second, and signs and undoes inline', () => {
    store.set(RECRUIT_VIEW_KEY, 'list');
    openRecruitScreen();
    const s = getState();
    const pools = recruitPools(s);
    for (const row of rows()) {
      const id = row.attrs['data-row-player']!;
      const line = row.querySelector('.nrl-recruit-line')!;
      expect(line.children[0]!.textContent).toBe(pools.fits.get(id)!.text);
    }
    const id = pools.pickId!;
    const p = s.freeAgents.find((x) => x.id === id)!;
    const notify = vi.fn(); const off = bus.on('ui:notify', notify);
    action(rows().find((r) => r.attrs['data-row-player'] === id)!).click();
    pickRole();
    expect(getState().money).toBe(s.money - signingFee(s, p));
    expect(rowIds()).not.toContain(id);
    expect(notify.mock.calls.some(([e]) => e.action?.label === 'Undo')).toBe(true);
    expect(undoNow()).toBe(true);
    expect(getState().freeAgents).toEqual(s.freeAgents);
    expect(rowIds()).toContain(id);
    off();
  });

  it.each(['before redraw', 'after redraw'])('ignores the old List Sign %s during a career replacement', (when) => {
    const replacement = { ...getState(), clubName: 'Replacement Club' };
    const notify = vi.fn();
    bus.on('ui:notify', notify);
    let stale: StubNode;
    const off = bus.on('state:changed', (s) => {
      if (s !== replacement || when !== 'before redraw') return;
      expect(stale.isConnected).toBe(true);
      stale.click();
    });
    store.set(RECRUIT_VIEW_KEY, 'list');
    openRecruitScreen();
    const id = rowIds()[0]!;
    const rowAction = () => action(rows().find((row) => row.attrs['data-row-player'] === id)!);
    stale = rowAction();
    const player = replacement.freeAgents.find((p) => p.id === id)!;
    loadState(replacement);
    off();

    expect(stale.isConnected).toBe(false);
    if (when === 'after redraw') stale.click();
    expect(getState().money).toBe(replacement.money);
    expect(getState().squad).toHaveLength(replacement.squad.length);
    expect(currentOffer()).toBeNull();
    expect(notify).not.toHaveBeenCalled();

    rowAction().click();
    pickRole();
    expect(getState().money).toBe(replacement.money - signingFee(replacement, player));
    expect(getState().squad.map((p) => p.id)).toContain(id);
    expect(currentOffer()?.kind).toBe('sign');
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('marks out-of-reach rows in All with the short refusal and how far under the fit line', () => {
    store.set(RECRUIT_VIEW_KEY, 'list');
    tightBank();
    openRecruitScreen();
    which('all').click();
    const refused = rows().filter((r) => action(r).disabled);
    expect(refused.length).toBeGreaterThan(0);
    for (const row of refused) expect(action(row).textContent).toMatch(/^(NEED \$[\d.]+k?|OVER CAP|SQUAD FULL)$/);
  });
});

it.each([false, true])('describes discovery in the second row and its title (League career: %s)', async (league) => {
  if (league) await installLeagueCareer();
  setState({ week: 4 });
  openRecruitScreen();
  const discovery = screen().querySelector('[data-recruit-discovery]')!;
  const pool = recruitPools(getState()).all.length;
  if (league) {
    expect(discovery.textContent).toBe('new at league choice');
    expect(discovery.attrs.title).toBe(`${pool} free agents in the pool. New players arrive when you choose next season’s league.`);
  } else {
    expect(discovery.textContent).toBe('next discovery after this week');
    expect(discovery.attrs.title).toBe(`${pool} free agents in the pool. Discovery refreshes after this week.`);
  }
});

it('an empty discovery list does not promise player births on refresh', () => {
  const s = getState();
  setState({ freeAgents: [], playerPopulation: { ...s.playerPopulation, shortlistIds: [] } });
  openRecruitScreen();
  expect(screen().querySelector('.nrl-screen-empty')!.textContent).toBe('No free agents available. Discovery refreshes in 4 weeks.');
  expect(screen().textContent).not.toMatch(/new players|players arrive/i);
});

describe('import spots (docs/specs/basketball-recruiting.md §2)', () => {
  const hold = (n: number): Player[] => {
    const s = getState();
    setState({ money: 5e6, squad: s.squad.map((p, i) => ({ ...p, deal: { ...p.deal!, salary: 1000 }, ...(i < n ? { import: true as const } : {}) })) });
    return getState().squad.slice(0, n);
  };
  const gauge = () => screen().querySelector('[data-recruit-imports]')!;

  it('counts the spots and names who holds them, marks an import and his one season, and signs him', async () => {
    await installLeagueCareer();
    const [first] = hold(1);
    openRecruitScreen();
    which('all').click();
    expect(gauge().words()).toContain('1/2');
    expect(gauge().attrs['aria-label']).toBe(`Imports 1 of 2: ${first!.name}.`);
    const him = recruitPools(getState()).all.find((p) => p.import)!;
    const card = cards().find((c) => c.attrs['data-recruit-card'] === him.id)!;
    expect(card.querySelector('[data-import]')!.textContent).toBe('Import');
    expect(card.words()).toContain('one season');
    expect(card.attrs['data-state']).not.toBe('refused');
    card.click();
    expect(cardBar().querySelector('[data-signbar-import]')!.textContent).toBe(`Import spot 2 of 2, beside ${first!.name}`);
  });

  it('refuses a third by name on the card, the list and the button, and still lets a local sign', async () => {
    await installLeagueCareer();
    const names = hold(2).map((p) => p.name);
    openRecruitScreen();
    which('all').click();
    const pools = recruitPools(getState());
    const him = pools.all.find((p) => p.import)!;
    expect(pools.canSign.some((p) => p.import)).toBe(false);
    expect(pools.canSign.length).toBeGreaterThan(0);
    const why = `IMPORTS FULL · ${names.map((n) => n.split(' ').pop()).join(' and ')}`;
    const card = cards().find((c) => c.attrs['data-recruit-card'] === him.id)!;
    expect(card.querySelector('.nrl-cardpart-reason')!.textContent).toBe(why);
    card.click();
    expect(cardSign().textContent).toBe(why);
    expect(cardSign().attrs['title'] ?? (cardSign() as unknown as { title: string }).title).toBe(`Both import spots are taken: ${names.join(' and ')}.`);
    layout('list').click();
    const row = rows().find((r) => r.attrs['data-row-player'] === him.id)!;
    expect(action(row).textContent).toBe('IMPORTS FULL');
  });
});

describe('recruit by need (docs/specs/basketball-recruiting.md §4)', () => {
  it('says what the side lacks over the list, and what each man changes on the sign bar and in the list', async () => {
    await installLeagueCareer();
    setState({ money: 1e9 });
    openRecruitScreen();
    const needs = sideNeeds(getState());
    const strip = screen().querySelector('[data-recruit-needs]')!;
    expect(strip.textContent).toBe(needsText(needs));
    expect(strip.attrs['data-recruit-needs']).toBe(needs.map((n) => n.id).join(' '));
    const said = (p: Player) => effectLines(signingEffect(getState(), p, needs)).map((l) => l.text);

    which('all').click();
    const man = getState().freeAgents.find((p) => p.id === cardIds()[0])!;
    cards()[0]!.click();
    expect(cardBar().querySelectorAll('[data-effect]').map((n) => n.textContent)).toEqual(said(man));

    layout('list').click();
    for (const row of rows()) {
      const p = getState().freeAgents.find((a) => a.id === row.attrs['data-row-player'])!;
      expect(row.querySelectorAll('[data-effect]').map((n) => n.textContent)).toEqual(said(p));
    }
  });

  it('leaves the strip out with no other club to compare with', () => {
    openRecruitScreen();
    expect(screen().querySelector('[data-recruit-needs]')).toBeNull();
  });
});
